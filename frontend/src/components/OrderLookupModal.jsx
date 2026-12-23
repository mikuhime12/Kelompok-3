import { useId, useState } from 'react';
import { ClipboardList, Loader2, Search, X } from 'lucide-react';
import { apiJson } from '../lib/api';
import { useModalA11y } from '../hooks/useModalA11y';
import { BookingCard } from './HistoryModal';

const inputCls = 'w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30';
const labelCls = 'text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1';

// Cek status & batalkan pesanan memakai nomor pesanan + kode akses (untuk pemesan tanpa akun).
export default function OrderLookupModal({ isOpen, onClose }) {
  const uid = useId();
  const dialogRef = useModalA11y(isOpen, onClose);
  const [orderId, setOrderId] = useState('');
  const [token, setToken] = useState('');
  const [state, setState] = useState({ loading: false, error: null, booking: null, token: '' });

  const load = async (id, code) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const body = await apiJson(`/api/bookings/${encodeURIComponent(id)}`, {
        headers: { 'x-booking-token': code },
      });
      setState({ loading: false, error: null, booking: body.data, token: code });
    } catch (error) {
      setState({ loading: false, error, booking: null, token: '' });
    }
  };

  if (!isOpen) return null;

  const submit = (event) => {
    event.preventDefault();
    if (!orderId.trim() || !token.trim()) return;
    load(orderId.trim(), token.trim());
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        tabIndex={-1}
        className="w-full sm:max-w-lg max-h-[92vh] bg-white sm:rounded-3xl rounded-t-3xl border border-emerald-100 shadow-2xl overflow-y-auto p-5 sm:p-7 focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-600 mb-1">Tanpa akun</p>
            <h2 id={`${uid}-title`} className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-emerald-600" aria-hidden="true" /> Cek Pesanan
            </h2>
          </div>
          <button type="button" onClick={onClose} className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition" aria-label="Tutup cek pesanan">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3" noValidate>
          <p className="text-xs text-slate-500">Masukkan nomor pesanan dan kode akses yang Anda terima saat memesan.</p>
          <div>
            <label htmlFor={`${uid}-id`} className={labelCls}>Nomor pesanan</label>
            <input id={`${uid}-id`} value={orderId} onChange={(e) => setOrderId(e.target.value)} className={`${inputCls} font-mono`} autoComplete="off" spellCheck={false} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
          </div>
          <div>
            <label htmlFor={`${uid}-token`} className={labelCls}>Kode akses</label>
            <input id={`${uid}-token`} type="password" value={token} onChange={(e) => setToken(e.target.value)} className={`${inputCls} font-mono`} autoComplete="off" spellCheck={false} />
          </div>
          <button
            type="submit"
            disabled={state.loading || !orderId.trim() || !token.trim()}
            className="w-full bg-[#12211d] hover:bg-emerald-900 text-white text-xs font-bold py-3 rounded-2xl transition disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
          >
            {state.loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            {state.loading ? 'Mencari…' : 'Cek Status'}
          </button>
        </form>

        <div className="mt-5" aria-live="polite">
          {state.error && (
            <p role="alert" className="text-xs font-semibold text-red-600">
              {state.error.status === 404
                ? 'Pesanan tidak ditemukan. Periksa kembali nomor pesanan dan kode akses.'
                : state.error.message}
            </p>
          )}
          {state.booking && (
            <BookingCard
              key={`${state.booking.id}-${state.booking.status}`}
              booking={state.booking}
              token={state.token}
              onChanged={() => load(state.booking.id, state.token)}
            />
          )}
        </div>
      </section>
    </div>
  );
}
