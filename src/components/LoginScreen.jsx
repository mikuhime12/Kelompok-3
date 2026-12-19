import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ArrowRight, CarFront, KeyRound, Mail, Moon, Sun, X } from 'lucide-react';
import { apiJson } from '../lib/api';
import { useModalA11y } from '../hooks/useModalA11y';

export default function LoginScreen({ onLogin, onClose, initialMode = 'login', isDarkMode, onToggleDarkMode }) {
  const [isRegistering, setIsRegistering] = useState(initialMode === 'register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [feedback, setFeedback] = useState('');
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const dialogRef = useModalA11y(true, onClose);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loading) return;
    setFeedback('');
    setIsError(false);
    setLoading(true);

    const endpoint = isRegistering ? '/api/register' : '/api/login';
    const payload = isRegistering ? { nama: name, email, password } : { email, password };

    try {
      const data = await apiJson(endpoint, { method: 'POST', json: payload });
      if (isRegistering) {
        setFeedback('Registrasi berhasil. Silakan login.');
        setIsRegistering(false);
        setPassword('');
      } else {
        onLogin(data.user);
      }
    } catch (error) {
      setIsError(true);
      setFeedback(error.message || 'Permintaan gagal.');
    } finally {
      setLoading(false);
    }
  };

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
        className="fixed top-4 right-16 z-[70] w-10 h-10 rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:text-purple-700 transition flex items-center justify-center"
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
            <div className="w-11 h-11 rounded-2xl bg-[#d5f36a] text-[#173c35] flex items-center justify-center">
              <CarFront className="w-6 h-6" />
            </div>
            <span className="text-2xl font-black">Rent-Go</span>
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
            {isRegistering ? 'Mulai perjalananmu' : 'Selamat datang'}
          </p>
          <h2 id="auth-title" className="text-3xl font-extrabold text-slate-900 mb-2">
            {isRegistering ? 'Buat akun Rent-Go' : 'Masuk ke Rent-Go'}
          </h2>
          <p className="text-sm text-slate-500 mb-8">
            {isRegistering
              ? 'Daftar untuk mulai menggunakan layanan rental kendaraan.'
              : 'Masuk untuk melanjutkan ke layanan rental kendaraan.'}
          </p>

          <form onSubmit={handleSubmit} className="space-y-5">
            {isRegistering && (
              <label className="block">
                <span className="block text-xs font-bold text-slate-700 mb-2">Nama lengkap</span>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Nama lengkap"
                  className="w-full h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/10"
                />
              </label>
            )}
            <label className="block">
              <span className="block text-xs font-bold text-slate-700 mb-2">Email</span>
              <span className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 h-12 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/10">
                <Mail className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <input
                  type={isRegistering ? 'email' : 'text'}
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={isRegistering ? 'nama@email.com' : 'nama@email.com atau admin'}
                  className="w-full text-sm outline-none placeholder:text-slate-400"
                />
              </span>
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-slate-700 mb-2">Kata sandi</span>
              <span className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 h-12 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/10">
                <KeyRound className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <input
                  type="password"
                  required
                  autoComplete={isRegistering ? 'new-password' : 'current-password'}
                  minLength={isRegistering ? 8 : undefined}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={isRegistering ? 'Buat kata sandi' : 'Masukkan kata sandi'}
                  className="w-full text-sm outline-none placeholder:text-slate-400"
                />
              </span>
            </label>
            <button type="submit" disabled={loading} className="w-full h-12 rounded-xl bg-[#173c35] hover:bg-[#20564b] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-70 disabled:cursor-not-allowed">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {loading ? 'Memproses…' : isRegistering ? 'Daftar' : 'Masuk'} {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
            {feedback && (
            <p className={`mt-4 text-center text-sm ${isError ? 'text-red-600 font-semibold' : 'text-emerald-700'}`} role={isError ? 'alert' : 'status'}>
            {feedback}
            </p>)}
          </form>
          <p className="text-sm text-slate-600 mt-6 text-center">
            {isRegistering ? 'Sudah punya akun?' : 'Belum punya akun?'}{' '}
            <button
              type="button"
              onClick={() => setIsRegistering(!isRegistering)}
              className="font-bold text-emerald-800 hover:text-emerald-950"
            >
              {isRegistering ? 'Masuk' : 'Daftar'}
            </button>
          </p>
        </section>
      </div>
    </div>
  );
}
