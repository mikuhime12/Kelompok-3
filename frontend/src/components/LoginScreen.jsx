import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ArrowRight, Eye, EyeOff, KeyRound, Mail, Moon, Sun, X } from 'lucide-react';
import { apiJson } from '../lib/api';
import { useModalA11y } from '../hooks/useModalA11y';
import { validateAuthForm } from '../lib/validation';

// Mode: login | register | forgot (minta tautan reset) | reset (dari tautan email)
export default function LoginScreen({
  onLogin, onClose, initialMode = 'login', resetToken = '', isDarkMode, onToggleDarkMode,
}) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [feedback, setFeedback] = useState('');
  const [isError, setIsError] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const dialogRef = useModalA11y(true, onClose);
  const isRegistering = mode === 'register';

  const switchMode = (next) => {
    setMode(next);
    setFieldErrors({});
    setShowPassword(false);
    setFeedback('');
    setIsError(false);
    setNeedsVerification(false);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loading) return;
    setFeedback('');
    setIsError(false);
    setNeedsVerification(false);

    const errors = validateAuthForm(mode, { name, email, password, confirmPassword });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setLoading(true);
    try {
      if (mode === 'register') {
        const data = await apiJson('/api/register', {
          method: 'POST',
          json: { nama: name.trim(), email: email.trim().toLowerCase(), password },
        });
        setFeedback(data.message || 'Registrasi berhasil. Periksa email Anda untuk verifikasi.');
        setMode('login');
        setPassword('');
      } else if (mode === 'forgot') {
        const data = await apiJson('/api/forgot-password', {
          method: 'POST',
          json: { email: email.trim().toLowerCase() },
        });
        setFeedback(data.message);
      } else if (mode === 'reset') {
        const data = await apiJson('/api/reset-password', {
          method: 'POST',
          json: { token: resetToken, newPassword: password },
        });
        setFeedback(data.message);
        setMode('login');
        setPassword('');
        setConfirmPassword('');
      } else {
        const data = await apiJson('/api/login', {
          method: 'POST',
          json: { email: email.trim().toLowerCase(), password },
        });
        onLogin(data.user);
      }
    } catch (error) {
      setIsError(true);
      setFeedback(error.message || 'Permintaan gagal.');
      if (error.code === 'EMAIL_NOT_VERIFIED') setNeedsVerification(true);
    } finally {
      setLoading(false);
    }
  };

  const resendVerification = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const data = await apiJson('/api/resend-verification', {
        method: 'POST',
        json: { email: email.trim().toLowerCase() },
      });
      setIsError(false);
      setNeedsVerification(false);
      setFeedback(data.message);
    } catch (error) {
      setIsError(true);
      setFeedback(error.message || 'Gagal mengirim ulang email verifikasi.');
    } finally {
      setLoading(false);
    }
  };

  const titles = {
    login: ['Selamat datang', 'Masuk ke Rent-Go', 'Masuk untuk melanjutkan ke layanan rental kendaraan.'],
    register: ['Mulai perjalananmu', 'Buat akun Rent-Go', 'Daftar lalu verifikasi email Anda untuk mulai menggunakan layanan rental kendaraan.'],
    forgot: ['Lupa password', 'Reset password', 'Masukkan email akun Anda; tautan reset password akan dikirim ke email tersebut.'],
    reset: ['Reset password', 'Buat password baru', 'Masukkan password baru untuk akun Anda.'],
  };
  const [eyebrow, title, subtitle] = titles[mode] ?? titles.login;
  const submitLabel = {
    login: 'Masuk', register: 'Daftar', forgot: 'Kirim tautan reset', reset: 'Simpan password baru',
  }[mode];

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-title"
      tabIndex={-1}
      className="fixed inset-0 z-[60] overflow-y-auto bg-slate-950/55 p-4 sm:p-8 flex items-center justify-center focus:outline-none"
    >
      <button
        type="button"
        onClick={onToggleDarkMode}
        className="fixed top-4 right-16 z-[70] w-10 h-10 rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:text-emerald-700 transition flex items-center justify-center"
        aria-label={isDarkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
        title={isDarkMode ? 'Mode terang' : 'Mode gelap'}
      >
        {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>
      <button type="button" onClick={onClose} className="fixed top-4 right-4 z-[70] w-10 h-10 rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:text-slate-900 transition flex items-center justify-center" aria-label="Tutup">
        <X className="w-4 h-4" />
      </button>
      <div className="w-full max-w-5xl min-h-[620px] grid lg:grid-cols-[1.05fr_0.95fr] bg-white rounded-[2rem] overflow-hidden shadow-2xl shadow-emerald-950/10">
        <section className="relative min-h-[270px] lg:min-h-full bg-[#173c35] text-white p-8 sm:p-12 flex flex-col justify-between overflow-hidden">
          <img
            src="https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1400&q=85"
            alt="Mobil siap disewa"
            className="absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-luminosity"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-[#173c35]/95 via-[#173c35]/70 to-[#173c35]/20" />
          <div className="relative flex items-center gap-3">
            <img src="/foxrent-logo.svg" alt="Logo Rent-Go" className="w-14 h-14 object-contain" />
            <span className="flex flex-col">
              <span className="text-2xl font-black leading-tight">Rent-Go</span>
              <span className="text-[9px] font-bold tracking-widest text-white/70 uppercase">Rental Kendaraan</span>
            </span>
          </div>
          <div className="relative max-w-md py-10 lg:py-0">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#d5f36a] mb-4">Rental mobil & motor</p>
            <h1 className="text-4xl sm:text-5xl font-extrabold leading-tight mb-4">Perjalananmu, pilih kendaraanmu.</h1>
            <p className="text-sm text-white/75 leading-relaxed">Temukan kendaraan yang pas untuk jalan hari ini. Masuk untuk melihat armada dan mulai menyewa.</p>
          </div>
          <p className="relative text-xs text-white/55">© 2026 Rent-Go</p>
        </section>

        <section className="p-7 sm:p-12 lg:p-14 flex flex-col justify-center">
          <div className="w-12 h-1 bg-[#d5f36a] rounded-full mb-8" />
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-emerald-800 mb-3">
            {eyebrow}
          </p>
          <h2 id="auth-title" className="text-3xl font-extrabold text-slate-900 mb-2">
            {title}
          </h2>
          <p className="text-sm text-slate-500 mb-8">
{subtitle}
          </p>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {isRegistering && (
              <label className="block">
                <span className="block text-xs font-bold text-slate-700 mb-2">Nama lengkap</span>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  maxLength={100}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? 'auth-name-error' : undefined}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Nama lengkap"
                  className="w-full h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none placeholder:text-slate-500 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/10"
                />
                {fieldErrors.name && <span id="auth-name-error" role="alert" className="block text-xs font-semibold text-red-600 mt-1.5">{fieldErrors.name}</span>}
              </label>
            )}
            {mode !== 'reset' && (
            <label className="block">
              <span className="block text-xs font-bold text-slate-700 mb-2">Email</span>
              <span className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 h-12 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/10">
                <Mail className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <input
                  type={mode === 'login' ? 'text' : 'email'}
                  required
                  autoComplete="email"
                  maxLength={100}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={mode === 'login' ? 'nama@email.com atau admin' : 'nama@email.com'}
                  className="w-full text-sm outline-none placeholder:text-slate-500"
                />
              </span>
              {fieldErrors.email && <span id="auth-email-error" role="alert" className="block text-xs font-semibold text-red-600 mt-1.5">{fieldErrors.email}</span>}
            </label>
            )}
            {mode !== 'forgot' && (
            <label className="block">
              <span className="block text-xs font-bold text-slate-700 mb-2">{mode === 'reset' ? 'Password baru' : 'Kata sandi'}</span>
              <span className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 h-12 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/10">
                <KeyRound className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  minLength={mode === 'login' ? undefined : 8}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'auth-password-error' : undefined}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={mode === 'login' ? 'Masukkan kata sandi' : 'Buat kata sandi (min. 8 karakter)'}
                  className="w-full text-sm outline-none placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  aria-pressed={showPassword}
                  className="text-slate-500 hover:text-emerald-800 flex-shrink-0"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </span>
              {fieldErrors.password && <span id="auth-password-error" role="alert" className="block text-xs font-semibold text-red-600 mt-1.5">{fieldErrors.password}</span>}
            </label>
            )}
            {mode === 'reset' && (
              <label className="block">
                <span className="block text-xs font-bold text-slate-700 mb-2">Ulangi password baru</span>
                <span className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 h-12 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/10">
                  <KeyRound className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Ulangi password baru"
                    className="w-full text-sm outline-none placeholder:text-slate-500"
                  />
                </span>
              </label>
            )}
            <button type="submit" disabled={loading} className="w-full h-12 rounded-xl bg-[#173c35] hover:bg-[#20564b] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-70 disabled:cursor-not-allowed">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {loading ? 'Memproses…' : submitLabel} {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
            {feedback && (
            <p className={`mt-4 text-center text-sm ${isError ? 'text-red-600 font-semibold' : 'text-emerald-700'}`} role={isError ? 'alert' : 'status'}>
            {feedback}
            </p>)}
            {needsVerification && (
              <button
                type="button"
                onClick={resendVerification}
                disabled={loading}
                className="w-full text-sm font-bold text-emerald-800 hover:text-emerald-950 disabled:opacity-60"
              >
                Kirim ulang email verifikasi
              </button>
            )}
          </form>
          {mode === 'login' && (
            <p className="text-sm text-slate-600 mt-4 text-center">
              Lupa password?{' '}
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="font-bold text-emerald-800 hover:text-emerald-950"
              >
                Reset lewat email
              </button>
            </p>
          )}
          <p className="text-sm text-slate-600 mt-6 text-center">
            {mode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'}{' '}
            <button
              type="button"
              onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
              className="font-bold text-emerald-800 hover:text-emerald-950"
            >
              {mode === 'login' ? 'Daftar' : 'Masuk'}
            </button>
          </p>
        </section>
      </div>
    </div>
  );
}
