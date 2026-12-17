import { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Compass,
  DollarSign,
  Leaf,
  Loader2,
  LogOut,
  MapPin,
  PackageCheck,
  PlusCircle,
  ShoppingBag,
  Truck,
  User,
  Users,
} from 'lucide-react';
import { ApiError, apiClient, setAuthToken } from './data/apiClient.ts';
import {
  clearCachedSession,
  readCachedSession,
  readOfflineQueue,
  writeCachedSession,
} from './data/offlineQueue.ts';
import { ROLE_LABELS, type PlantationBlock, type PublicUser } from './domain/models.ts';
import { PWAInstallButton } from './presentation/components/PWAInstallButton.tsx';
import { AuthView } from './presentation/views/AuthView.tsx';
import { MandorDashboard, type MandorTab } from './presentation/views/MandorDashboard.tsx';
import { SuperAdminDashboard, type SuperAdminTab } from './presentation/views/SuperAdminDashboard.tsx';
import { UmkmDashboard, type UmkmTab } from './presentation/views/UmkmDashboard.tsx';
import { WarehouseDashboard, type WarehouseTab } from './presentation/views/WarehouseDashboard.tsx';

export default function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [blocks, setBlocks] = useState<PlantationBlock[]>([]);
  const [checkingSession, setCheckingSession] = useState(true);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  const [mandorTab, setMandorTab] = useState<MandorTab>('record');
  const [warehouseTab, setWarehouseTab] = useState<WarehouseTab>('intake');
  const [umkmTab, setUmkmTab] = useState<UmkmTab>('catalog');
  const [superAdminTab, setSuperAdminTab] = useState<SuperAdminTab>('blocks');

  useEffect(() => {
    let active = true;
    const cached = readCachedSession();

    apiClient
      .getSessionUser()
      .then(async (res) => {
        if (!active) return;
        setUser(res.user);
        setPendingOfflineCount(readOfflineQueue(res.user.id).length);
        let nextBlocks = cached?.blocks ?? [];
        try {
          const bRes = await apiClient.getBlocks();
          if (active) {
            nextBlocks = bRes.blocks;
            setBlocks(bRes.blocks);
          }
        } catch {
          if (active && nextBlocks.length > 0) {
            setBlocks(nextBlocks);
          }
        }
        writeCachedSession(res.user, nextBlocks);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          clearCachedSession();
          setAuthToken(null);
          setUser(null);
        } else if (cached) {
          setUser(cached.user);
          setBlocks(cached.blocks);
          setPendingOfflineCount(readOfflineQueue(cached.user.id).length);
        }
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = async (loggedUser: PublicUser, initialBlocks: PlantationBlock[]) => {
    setUser(loggedUser);
    setPendingOfflineCount(readOfflineQueue(loggedUser.id).length);
    let resolvedBlocks = initialBlocks;
    if (initialBlocks.length > 0) {
      setBlocks(initialBlocks);
    } else {
      try {
        const res = await apiClient.getBlocks();
        resolvedBlocks = res.blocks;
        setBlocks(res.blocks);
      } catch {
        // Fallback
      }
    }
    writeCachedSession(loggedUser, resolvedBlocks);
    setMandorTab('record');
    setWarehouseTab('intake');
    setUmkmTab('catalog');
    setSuperAdminTab('blocks');
  };

  const handleBlocksUpdated = (updatedBlocks: PlantationBlock[]) => {
    setBlocks(updatedBlocks);
    if (user) {
      writeCachedSession(user, updatedBlocks);
    }
  };

  const performLogout = async () => {
    setConfirmLogoutOpen(false);
    try {
      await apiClient.logout();
    } catch {
      // Ignore network errors during logout
    } finally {
      clearCachedSession();
      setAuthToken(null);
      setUser(null);
    }
  };

  const requestLogout = () => {
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    if (pendingOfflineCount > 0 || isOffline) {
      setConfirmLogoutOpen(true);
      return;
    }
    void performLogout();
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F4] text-sm text-[#526056]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#1B4D3E]" />
        <span>Memeriksa sesi TeaStock AI...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={(u, b) => void handleAuthenticated(u, b)} />;
  }

  const navItems =
    user.role === 'mandor'
      ? [
          { id: 'record' as const, label: 'Catat Panen', mobileLabel: 'Catat', icon: PlusCircle },
          {
            id: 'history' as const,
            label: pendingOfflineCount > 0 ? `Riwayat (${pendingOfflineCount})` : 'Riwayat',
            mobileLabel: pendingOfflineCount > 0 ? `Riwayat (${pendingOfflineCount})` : 'Riwayat',
            icon: ClipboardList,
          },
          { id: 'guide' as const, label: 'Blok & Target', mobileLabel: 'Blok', icon: Compass },
        ]
      : user.role === 'warehouse_admin'
        ? [
            { id: 'intake' as const, label: 'Penerimaan', mobileLabel: 'Terima', icon: ClipboardCheck },
            { id: 'inventory' as const, label: 'Stok & Olah', mobileLabel: 'Stok', icon: Boxes },
            { id: 'orders' as const, label: 'Pesanan', mobileLabel: 'Pesanan', icon: Truck },
          ]
        : user.role === 'super_admin'
          ? [
              { id: 'blocks' as const, label: 'Kelola Blok', mobileLabel: 'Blok', icon: MapPin },
              { id: 'pricing' as const, label: 'Atur Harga', mobileLabel: 'Harga', icon: DollarSign },
              { id: 'users' as const, label: 'Akun Pengguna', mobileLabel: 'Akun', icon: Users },
            ]
          : [
              { id: 'catalog' as const, label: 'Katalog Stok', mobileLabel: 'Katalog', icon: ShoppingBag },
              { id: 'shop_stock' as const, label: 'Stok Kedai', mobileLabel: 'Stok Kedai', icon: PackageCheck },
              { id: 'orders' as const, label: 'Pesanan Saya', mobileLabel: 'Pesanan', icon: ClipboardList },
              { id: 'profile' as const, label: 'Profil Mitra', mobileLabel: 'Profil', icon: User },
            ];

  const activeNavId =
    user.role === 'mandor'
      ? mandorTab
      : user.role === 'warehouse_admin'
        ? warehouseTab
        : user.role === 'super_admin'
          ? superAdminTab
          : umkmTab;

  const setActiveNavId = (id: string) => {
    if (user.role === 'mandor') setMandorTab(id as MandorTab);
    else if (user.role === 'warehouse_admin') setWarehouseTab(id as WarehouseTab);
    else if (user.role === 'super_admin') setSuperAdminTab(id as SuperAdminTab);
    else setUmkmTab(id as UmkmTab);
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F6F7F4] pb-20 text-[#17211B] md:pb-8">
      <header className="sticky top-0 z-30 border-b border-[#E2E6DC] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-3.5 sm:h-14 sm:gap-6 sm:px-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveNavId(navItems[0].id);
            }}
            className="flex items-center gap-1.5 font-display text-base font-bold tracking-tight text-[#17211B] whitespace-nowrap shrink-0 sm:text-lg"
          >
            <Leaf className="h-4 w-4 text-[#1B4D3E] sm:h-5 sm:w-5" />
            <span>TeaStock AI</span>
          </a>

          <nav className="hidden items-center gap-6 md:flex" aria-label="Menu peran utama">
            {navItems.map((item) => {
              const active = activeNavId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNavId(item.id)}
                  className={`min-h-[42px] border-b-2 px-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#1B4D3E] text-[#1B4D3E]'
                      : 'border-transparent text-[#526056] hover:text-[#17211B]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0 sm:gap-2">
            <PWAInstallButton compact />
            <span className="hidden text-xs font-medium text-[#526056] lg:inline whitespace-nowrap">
              {ROLE_LABELS[user.role].short}
            </span>
            <button
              type="button"
              onClick={requestLogout}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#DCE2D7] bg-white px-2.5 text-xs font-semibold text-[#17211B] transition-colors hover:bg-[#F3F5F0] whitespace-nowrap shrink-0 sm:min-h-[42px] sm:rounded-xl sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-6xl px-3.5 py-3 sm:px-6 sm:py-6">
        {user.role === 'mandor' && (
          <MandorDashboard
            user={user}
            blocks={blocks}
            activeTab={mandorTab}
            onChangeTab={setMandorTab}
            onOfflineQueueCountChange={setPendingOfflineCount}
          />
        )}
        {user.role === 'warehouse_admin' && (
          <WarehouseDashboard
            user={user}
            activeTab={warehouseTab}
            onChangeTab={setWarehouseTab}
            onBlocksUpdated={handleBlocksUpdated}
          />
        )}
        {user.role === 'super_admin' && (
          <SuperAdminDashboard
            user={user}
            blocks={blocks}
            activeTab={superAdminTab}
            onChangeTab={setSuperAdminTab}
            onBlocksUpdated={handleBlocksUpdated}
          />
        )}
        {user.role === 'umkm_partner' && (
          <UmkmDashboard
            user={user}
            activeTab={umkmTab}
            onChangeTab={setUmkmTab}
          />
        )}
      </main>

      <nav
        aria-label="Navigasi bawah seluler"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#E2E6DC] bg-white/95 backdrop-blur-md md:hidden"
      >
        <div
          className={`grid h-[58px] items-center ${
            navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
          }`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNavId(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  active ? 'text-[#1B4D3E]' : 'text-[#526056]'
                }`}
              >
                <Icon className={`h-[19px] w-[19px] ${active ? 'stroke-[2.3]' : 'stroke-[1.75]'}`} />
                <span className="text-[11px] font-semibold leading-tight whitespace-nowrap truncate max-w-[84px]">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Safe Logout Confirm Sheet when offline or pending queue exists */}
      {confirmLogoutOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="w-full max-w-sm rounded-t-3xl bg-white p-5 sm:rounded-3xl space-y-4">
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
              <div className="space-y-1">
                <h3 className="font-display text-lg font-semibold text-[#17211B]">Yakin Ingin Keluar Akun?</h3>
                <p className="text-sm leading-relaxed text-[#526056]">
                  {pendingOfflineCount > 0
                    ? `Masih ada ${pendingOfflineCount} catatan panen di HP yang belum terkirim ke server.`
                    : 'Sinyal internet sedang terputus.'}{' '}
                  Jika Anda keluar sekarang, Anda perlu sinyal internet untuk masuk kembali.
                </p>
              </div>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmLogoutOpen(false)}
                className="min-h-[48px] flex-1 rounded-xl bg-[#1B4D3E] text-sm font-semibold text-white hover:bg-[#153D31]"
              >
                Tetap Masuk
              </button>
              <button
                type="button"
                onClick={() => void performLogout()}
                className="min-h-[48px] flex-1 rounded-xl border border-red-200 bg-white text-sm font-semibold text-red-700 hover:bg-red-50"
              >
                Keluar Saja
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
