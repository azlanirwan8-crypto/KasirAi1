import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, QrCode, Search, X } from 'lucide-react';

export interface QrQuickPickOption {
  code: string;
  title: string;
  subtitle?: string;
}

interface QrScannerSheetProps {
  open: boolean;
  title: string;
  subtitle: string;
  placeholder: string;
  quickOptions?: QrQuickPickOption[];
  errorMessage?: string | null;
  onDetected: (rawCode: string) => void;
  onClose: () => void;
}

export function QrScannerSheet({
  open,
  title,
  subtitle,
  placeholder,
  quickOptions = [],
  errorMessage,
  onDetected,
  onClose,
}: QrScannerSheetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');

  useEffect(() => {
    if (!open) {
      setCameraActive(false);
      setCameraError(null);
      setManualInput('');
      return;
    }

    let cancelled = false;
    let rafId = 0;

    const stopStream = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCameraActive(false);
    };

    const startCamera = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Kamera tidak tersedia di perangkat ini. Pilih atau ketik kode di bawah.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
        setCameraError(null);

        const scanFrame = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
            const w = Math.min(480, video.videoWidth);
            const h = Math.round((video.videoHeight / video.videoWidth) * w);
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, w, h);
              const imgData = ctx.getImageData(0, 0, w, h);
              const code = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code?.data) {
                stopStream();
                onDetected(code.data.trim());
                return;
              }
            }
          }
          rafId = requestAnimationFrame(scanFrame);
        };

        rafId = requestAnimationFrame(scanFrame);
      } catch {
        if (!cancelled) {
          setCameraError('Izin kamera tidak aktif. Pilih atau ketik kode secara manual di bawah.');
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open, onDetected]);

  if (!open) return null;

  const filtered = quickOptions.filter((opt) => {
    const q = manualInput.trim().toLowerCase();
    if (!q) return true;
    return (
      opt.code.toLowerCase().includes(q) ||
      opt.title.toLowerCase().includes(q) ||
      (opt.subtitle && opt.subtitle.toLowerCase().includes(q))
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6 space-y-4">
        <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#17211B]">{title}</h3>
            <p className="text-sm text-[#526056]">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemindai QR"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526056] hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-[#DCE2D7] bg-[#132018]">
          <video ref={videoRef} playsInline muted className="h-44 w-full object-cover" />
          <canvas ref={canvasRef} className="hidden" />
          {cameraActive ? (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <div className="h-28 w-28 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              <span className="mt-2 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
                Arahkan kamera ke kotak QR
              </span>
            </div>
          ) : (
            <div className="flex h-44 flex-col items-center justify-center gap-2 px-4 text-center text-white/85">
              <Camera className="h-6 w-6" />
              <span className="text-xs leading-relaxed">
                {cameraError || 'Menyiapkan kamera pemindai QR...'}
              </span>
            </div>
          )}
        </div>

        {errorMessage && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
            {errorMessage}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualInput.trim()) onDetected(manualInput.trim());
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B796E]" />
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder={placeholder}
              className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] pl-10 pr-3.5 text-sm text-[#17211B] focus:border-[#1B4D3E] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!manualInput.trim()}
            className="min-h-[48px] rounded-xl bg-[#1B4D3E] px-4 text-sm font-semibold text-white hover:bg-[#153D31] disabled:opacity-50"
          >
            Pakai
          </button>
        </form>

        {filtered.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#526056]">Atau pilih langsung dari daftar:</div>
            <div className="max-h-56 space-y-2 overflow-y-auto">
              {filtered.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onDetected(opt.code)}
                  className="flex min-h-[54px] w-full items-center justify-between gap-3 rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3.5 py-2.5 text-left hover:border-[#1B4D3E]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#17211B] truncate">{opt.title}</div>
                    {opt.subtitle && <div className="font-mono-num text-xs text-[#526056]">{opt.subtitle}</div>}
                  </div>
                  <QrCode className="h-5 w-5 shrink-0 text-[#1B4D3E]" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
