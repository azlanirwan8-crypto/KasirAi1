import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
  };

  if (deferredPrompt) {
    return (
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        className={
          compact
            ? 'inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1B4D3E]/30 bg-[#EDF2EE] px-3 text-xs font-semibold text-[#1B4D3E] hover:bg-[#DFEAE2] whitespace-nowrap shrink-0'
            : 'inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[#1B4D3E]/30 bg-[#EDF2EE] px-4 text-sm font-semibold text-[#1B4D3E] hover:bg-[#DFEAE2]'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{compact ? 'Pasang App' : 'Pasang TeaStock AI ke Layar HP'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE2D7] bg-white px-3 text-xs font-semibold text-[#1B4D3E] hover:bg-[#EDF2EE] whitespace-nowrap shrink-0'
              : 'inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[#DCE2D7] bg-white px-4 text-sm font-semibold text-[#1B4D3E] hover:bg-[#EDF2EE]'
          }
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          <span>{compact ? 'Simpan ke HP' : 'Simpan Aplikasi di iPhone / iPad'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4">
            <div className="w-full max-w-sm rounded-t-3xl bg-white p-5 sm:rounded-3xl space-y-4">
              <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-lg font-semibold text-[#17211B]">Simpan ke Layar Utama HP</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526056]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ol className="space-y-2.5 text-sm leading-relaxed text-[#526056]">
                <li>1. Ketuk tombol <strong>Bagikan (Share)</strong> di bagian bawah browser Safari.</li>
                <li>2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</li>
                <li>3. Ketuk <strong>Tambah</strong> agar aplikasi bisa dibuka langsung meski tanpa sinyal.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="min-h-[48px] w-full rounded-xl bg-[#1B4D3E] text-sm font-semibold text-white"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
