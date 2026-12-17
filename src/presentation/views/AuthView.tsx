import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Leaf, Loader2, UserCheck, Zap } from 'lucide-react';
import { apiClient, setAuthToken } from '../../data/apiClient.ts';
import { ROLE_LABELS, type PlantationBlock, type PublicUser, type UserRole } from '../../domain/models.ts';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';

interface AuthViewProps {
  onAuthenticated: (user: PublicUser, blocks: PlantationBlock[]) => void;
}

const PUBLIC_REGISTER_ROLES: UserRole[] = ['mandor', 'warehouse_admin', 'umkm_partner'];

export function AuthView({ onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [registerStep, setRegisterStep] = useState<1 | 2 | 3>(1);
  const [blocks, setBlocks] = useState<PlantationBlock[]>([]);
  const [demoRoles, setDemoRoles] = useState<UserRole[]>([]);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('mandor');
  const [defaultBlockCode, setDefaultBlockCode] = useState('BLK-A1');
  const [organizationName, setOrganizationName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [demoLoadingRole, setDemoLoadingRole] = useState<UserRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .getBootstrapStatus()
      .then((res) => {
        if (!active) return;
        setBlocks(res.blocks);
        if (Array.isArray(res.demo_roles)) {
          setDemoRoles(res.demo_roles);
        } else if (res.demo_login_enabled) {
          setDemoRoles(['super_admin']);
        } else {
          setDemoRoles([]);
        }
        if (res.blocks[0]) {
          setDefaultBlockCode(res.blocks[0].block_code);
        }
      })
      .catch(() => {
        // Fallback
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDemoLogin = async (demoRole: UserRole) => {
    setError(null);
    setDemoLoadingRole(demoRole);
    try {
      const res = await apiClient.demoLogin(demoRole);
      setAuthToken(res.token);
      onAuthenticated(res.user, blocks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk uji coba.');
    } finally {
      setDemoLoadingRole(null);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Mohon isi username dan kata sandi.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.login({ username: username.trim(), password });
      setAuthToken(res.token);
      onAuthenticated(res.user, blocks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Username atau kata sandi salah.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (registerStep === 1) {
      setRegisterStep(2);
      return;
    }
    if (registerStep === 2) {
      if (fullName.trim().length < 2) {
        setError('Masukkan nama lengkap minimal 2 karakter.');
        return;
      }
      if (role === 'umkm_partner' && organizationName.trim().length < 2) {
        setError('Masukkan nama usaha UMKM Anda.');
        return;
      }
      setRegisterStep(3);
      return;
    }

    const cleanUsername = username.trim();
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUsername)) {
      setError('Username harus 3–32 karakter tanpa spasi (huruf, angka, titik, atau garis bawah).');
      return;
    }
    if (password.length < 6) {
      setError('Kata sandi minimal 6 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.register({
        username: cleanUsername,
        password,
        full_name: fullName.trim(),
        role,
        default_block_code: role === 'mandor' ? defaultBlockCode : undefined,
        organization_name: role === 'umkm_partner' ? organizationName.trim() : undefined,
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, blocks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan akun. Username mungkin sudah dipakai.');
    } finally {
      setSubmitting(false);
    }
  };

  const canDemoAdmin = demoRoles.includes('super_admin');

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F4F6F2] px-3.5 py-6 text-[#17211B] sm:px-6">
      <div className="mx-auto w-full max-w-sm space-y-4">
        <div className="text-center space-y-1.5">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#1B4D3E] text-white shadow-sm">
            <Leaf className="h-6 w-6" />
          </div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#17211B]">TeaStock AI</h1>
          <p className="text-xs text-[#526056]">
            {mode === 'login'
              ? 'Masuk ke akun Anda untuk mulai bekerja'
              : `Buat Akun Baru · Langkah ${registerStep} dari 3`}
          </p>
        </div>

        <PWAInstallButton />

        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#DCE2D7] bg-[#E2E6DC] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors ${
              mode === 'login' ? 'bg-white text-[#17211B] shadow-sm' : 'text-[#526056]'
            }`}
          >
            Masuk Akun
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setRegisterStep(1);
              setRole('mandor');
              setError(null);
            }}
            className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors ${
              mode === 'register' ? 'bg-white text-[#17211B] shadow-sm' : 'text-[#526056]'
            }`}
          >
            Daftar Baru
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-center text-xs font-medium text-red-800 sm:text-sm">
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <div className="space-y-3">
            <div className="rounded-2xl border border-[#DCE2D7] bg-white p-4 shadow-sm">
              <form onSubmit={handleLoginSubmit} className="space-y-3">
                <div>
                  <label htmlFor="username" className="mb-1 block text-xs font-semibold text-[#17211B] sm:text-sm">
                    Username
                  </label>
                  <input
                    id="username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: mandor.pangalengan"
                    className="min-h-[44px] w-full rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3 text-sm text-[#17211B] focus:border-[#1B4D3E] focus:outline-none sm:text-base"
                  />
                </div>

                <div>
                  <label htmlFor="password" className="mb-1 block text-xs font-semibold text-[#17211B] sm:text-sm">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="min-h-[44px] w-full rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] pl-3 pr-11 text-sm text-[#17211B] focus:border-[#1B4D3E] focus:outline-none sm:text-base"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute right-0.5 top-1/2 flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-lg text-[#526056] hover:bg-black/5"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#153D31] active:scale-[0.99] disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <>
                      <span>Masuk Sekarang</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            </div>

            {canDemoAdmin && (
              <div className="rounded-2xl border border-[#DCE2D7] bg-white p-3.5 shadow-sm space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[#526056]">
                  <span className="inline-flex items-center gap-1 text-[#1B4D3E]">
                    <Zap className="h-3.5 w-3.5" />
                    Akses Uji Coba Khusus Admin
                  </span>
                  <span>1 Ketuk</span>
                </div>
                <button
                  type="button"
                  disabled={demoLoadingRole !== null}
                  onClick={() => void handleDemoLogin('super_admin')}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3.5 text-left transition-colors hover:border-[#1B4D3E] hover:bg-[#EDF2EE] active:scale-[0.99] disabled:opacity-50"
                >
                  <span className="text-sm font-semibold text-[#17211B]">{ROLE_LABELS.super_admin.title}</span>
                  {demoLoadingRole === 'super_admin' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#1B4D3E]" />
                  ) : (
                    <ArrowRight className="h-4 w-4 text-[#1B4D3E]" />
                  )}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-[#DCE2D7] bg-white p-4 shadow-sm space-y-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#526056]">
                <span>Pendaftaran Akun</span>
                <span>Langkah {registerStep} dari 3</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[1, 2, 3].map((s) => (
                  <div
                    key={s}
                    className={`h-1.5 rounded-full transition-colors ${
                      registerStep >= s ? 'bg-[#1B4D3E]' : 'bg-[#E2E6DC]'
                    }`}
                  />
                ))}
              </div>
            </div>

            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              {registerStep === 1 && (
                <div className="space-y-2">
                  <div className="text-sm font-semibold text-[#17211B]">Langkah 1: Pilih Peran Anda</div>
                  {PUBLIC_REGISTER_ROLES.map((r) => {
                    const active = role === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRole(r)}
                        className={`w-full min-h-[52px] rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                          active
                            ? 'border-[#1B4D3E] bg-[#1B4D3E] text-white'
                            : 'border-[#DCE2D7] bg-[#F9FAF7] text-[#17211B] hover:bg-[#EDF2EE]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold">{ROLE_LABELS[r].title}</span>
                          {active && <UserCheck className="h-4 w-4 shrink-0" />}
                        </div>
                        <div className={`mt-0.5 text-xs leading-snug ${active ? 'text-white/90' : 'text-[#526056]'}`}>
                          {ROLE_LABELS[r].description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {registerStep === 2 && (
                <div className="space-y-3">
                  <div className="text-sm font-semibold text-[#17211B]">Langkah 2: Lengkapi Identitas</div>
                  <div>
                    <label htmlFor="reg_fullname" className="mb-1 block text-xs font-semibold text-[#17211B] sm:text-sm">
                      Nama Lengkap
                    </label>
                    <input
                      id="reg_fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Contoh: Ibu Siti / Pak Budi"
                      className="min-h-[44px] w-full rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3 text-sm text-[#17211B] focus:border-[#1B4D3E] focus:outline-none sm:text-base"
                    />
                  </div>

                  {role === 'mandor' && blocks.length > 0 && (
                    <div>
                      <label htmlFor="reg_block" className="mb-1 block text-xs font-semibold text-[#17211B] sm:text-sm">
                        Blok Kebun Utama
                      </label>
                      <select
                        id="reg_block"
                        value={defaultBlockCode}
                        onChange={(e) => setDefaultBlockCode(e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3 text-sm text-[#17211B]"
                      >
                        {blocks.map((b) => (
                          <option key={b.block_code} value={b.block_code}>
                            {b.block_code} — {b.block_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {role === 'umkm_partner' && (
                    <div>
                      <label htmlFor="reg_org" className="mb-1 block text-xs font-semibold text-[#17211B] sm:text-sm">
                        Nama Kedai / Usaha UMKM
                      </label>
                      <input
                        id="reg_org"
                        type="text"
                        required
                        value={organizationName}
                        onChange={(e) => setOrganizationName(e.target.value)}
                        placeholder="Contoh: Kedai Teh Nusantara"
                        className="min-h-[44px] w-full rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3 text-sm text-[#17211B]"
                      />
                    </div>
                  )}
                </div>
              )}

              {registerStep === 3 && (
                <div className="space-y-3">
                  <div className="text-sm font-semibold text-[#17211B]">Langkah 3: Buat Akun Masuk</div>
                  <div>
                    <label htmlFor="reg_uname" className="mb-1 block text-xs font-semibold text-[#17211B] sm:text-sm">
                      Username (Tanpa Spasi)
                    </label>
                    <input
                      id="reg_uname"
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                      placeholder="Contoh: budi.mandor"
                      className="min-h-[44px] w-full rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3 text-sm text-[#17211B]"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg_pass" className="mb-1 block text-xs font-semibold text-[#17211B] sm:text-sm">
                      Kata Sandi (Minimal 6 Karakter)
                    </label>
                    <div className="relative">
                      <input
                        id="reg_pass"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Buat kata sandi"
                        className="min-h-[44px] w-full rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] pl-3 pr-11 text-sm text-[#17211B]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                        className="absolute right-0.5 top-1/2 flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-lg text-[#526056] hover:bg-black/5"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex gap-2 pt-1">
                {registerStep > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setRegisterStep((prev) => (prev === 3 ? 2 : 1));
                    }}
                    className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-[#DCE2D7] bg-white px-4 text-sm font-semibold text-[#17211B] hover:bg-[#F3F5F0]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#153D31] disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Mendaftarkan...</span>
                    </>
                  ) : registerStep < 3 ? (
                    <>
                      <span>Lanjut Langkah {registerStep + 1}</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  ) : (
                    <>
                      <span>Selesai & Masuk</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="text-center text-xs text-[#6B796E]">
          TeaStock AI · Rantai Pasok Teh Digital
        </div>
      </div>
    </div>
  );
}
