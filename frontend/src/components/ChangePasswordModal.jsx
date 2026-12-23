import { useState } from 'react';
import { KeyRound, Loader2, ShieldAlert, X } from 'lucide-react';
import { apiJson } from '../lib/api';
import { useModalA11y } from '../hooks/useModalA11y';

/**
 * Ganti password untuk akun yang sedang login (client maupun admin).
 * - required=true (production + password bawaan): tidak bisa ditutup
 *   sebelum password diganti.
 * - required=false: pengingat yang bisa ditunda ("Nanti saja"), dipakai
 *   di lokal agar login admin/admin tetap nyaman dipakai.
 */
export default function ChangePasswordModal({ user, required = false, onClose, onChanged }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [feedback, setFeedback] = useState('');
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const dialogRef = useModalA11y(true, required ? () => {} : onClose);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loading) return;
    setFeedback('');
    setIsError(false);
    if (newPassword !== confirmPassword) {
      setIsError(true);
      setFeedback('Konfirmasi password baru tidak sama.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiJson('/api/change-password', {
        method: 'POST',
        json: { currentPassword, newPassword },
      });
      onChanged?.(data.user);
    } catch (error) {
      setIsError(true);
      setFeedback(error.message || 'Gagal mengganti password.');
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    'w-full h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/10';

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-title"
      tabIndex={-1}
      className="fixed inset-0 z-[70] overflow-y-auto bg-slate-950/55 p-4 flex items-center justify-center focus:outline-none"
    >
      <div className="relative w-full max-w-md bg-white rounded-[1.75rem] p-7 sm:p-9 shadow-2xl">
        {!required && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 w-9 h-9 rounded-full border border-slate-200 bg-white text-slate-600 flex items-center justify-center hover:text-slate-900"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <span className="w-12 h-12 rounded-2xl bg-[#173c35] text-[#d5f36a] flex items-center justify-center">
          <KeyRound className="w-6 h-6" />
        </span>
        <h2 id="change-password-title" className="text-2xl font-extrabold text-slate-900 mt-5">
          Ganti password
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          {user?.email ? `Akun ${user.email}. ` : ''}
          {required
            ? 'Password bawaan wajib diganti sebelum melanjutkan.'
            : user?.mustChangePassword
              ? 'Akun ini masih memakai password bawaan. Ganti sekarang agar aman, terutama sebelum deploy.'
              : 'Masukkan password saat ini dan password baru Anda.'}
        </p>
        {user?.mustChangePassword && !required && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-semibold text-amber-800">
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            Di production, ganti password ini wajib dan tidak bisa ditunda.
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 mt-6">
          <label className="block">
            <span className="block text-xs font-bold text-slate-700 mb-2">Password saat ini</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-slate-700 mb-2">
              Password baru (minimal 8 karakter)
            </span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-slate-700 mb-2">Ulangi password baru</span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className={inputCls}
            />
          </label>
          {feedback && (
            <p
              className={`text-center text-sm ${isError ? 'text-red-600 font-semibold' : 'text-emerald-700'}`}
              role={isError ? 'alert' : 'status'}
            >
              {feedback}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 rounded-xl bg-[#173c35] hover:bg-[#20564b] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {loading ? 'Memproses…' : 'Ganti password'}
          </button>
          {!required && (
            <button
              type="button"
              onClick={onClose}
              className="w-full text-sm font-bold text-slate-500 hover:text-slate-800 py-1"
            >
              Nanti saja
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
