import { useId, useState } from 'react';
import { AlertCircle, CalendarClock, CarFront, CheckCircle2, Loader2, MapPin, RefreshCw, X } from 'lucide-react';
import { apiJson } from '../lib/api';
import { useModalA11y } from '../hooks/useModalA11y';
import { CANCELLABLE, statusMeta } from '../lib/bookingStatus';
import { formatDateTime, formatRupiah } from '../lib/datetime';

export function BookingCard({ booking, onChanged, token }) {
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const reasonId = useId();
  const meta = statusMeta(booking.status);

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiJson(`/api/bookings/${booking.id}/cancel`, {
        method: 'POST',
        json: reason.trim() ? { reason: reason.trim() } : {},
        headers: token ? { 'x-booking-token': token } : undefined,
      });
      setConfirming(false);
      onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 hover:border-emerald-200 transition">
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="w-14 h-14 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
          <CarFront className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                {booking.rentalType === 'driver' ? 'Dengan Supir' : 'Lepas Kunci'}
              </p>
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 truncate">{booking.vehicle.name}</h3>
            </div>
            <span className={`flex-shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold ${meta.cls}`}>{meta.label}</span>
          </div>

          <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-500">
            <div><dt className="inline">Ambil: </dt><dd className="inline font-semibold text-slate-700">{formatDateTime(booking.pickupAt)}</dd></div>
            <div><dt className="inline">Kembali: </dt><dd className="inline font-semibold text-slate-700">{formatDateTime(booking.returnAt)}</dd></div>
            <div className="flex items-center gap-1"><MapPin className="w-3 h-3 text-emerald-500" aria-hidden="true" /><span className="capitalize">{booking.cityId}</span> · {booking.durationDays} hari</div>
            <div className="sm:text-right font-extrabold text-slate-900">{formatRupiah(booking.priceBreakdown.total)}</div>
          </dl>
          {booking.cancelReason && <p className="mt-1 text-[11px] text-slate-500">Alasan: {booking.cancelReason}</p>}

          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-[10px] text-slate-500">Dipesan {formatDateTime(booking.createdAt)}</span>
            {CANCELLABLE.includes(booking.status) && !confirming && (
              <button type="button" onClick={() => setConfirming(true)} className="text-[11px] font-bold text-red-600 hover:underline">
                Batalkan pesanan
              </button>
            )}
          </div>

          {confirming && (
            <div className="mt-3 rounded-xl bg-red-50/60 border border-red-100 p-3 space-y-2">
              <label htmlFor={reasonId} className="text-[11px] font-bold text-slate-700 block">Alasan pembatalan (opsional)</label>
              <input
                id={reasonId} type="text" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-red-300"
              />
              <p className="text-[10px] text-slate-500">Pembatalan gratis hanya sampai 24 jam sebelum penjemputan.</p>
              {error && <p role="alert" className="text-[11px] font-semibold text-red-600">{error.message}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={cancel} disabled={busy} className="inline-flex items-center gap-1.5 bg-red-600 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg disabled:opacity-60">
                  {busy && <Loader2 className="w-3 h-3 animate-spin" />} Ya, batalkan
                </button>
                <button type="button" onClick={() => { setConfirming(false); setError(null); }} disabled={busy} className="text-[11px] font-bold text-slate-600 px-3 py-1.5">
                  Tidak
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export default function HistoryModal({ isOpen, onClose, user, history }) {
  const titleId = useId();
  const dialogRef = useModalA11y(isOpen, onClose);
  if (!isOpen) return null;

  const { data, loading, error, reload } = history;
  const items = data ?? [];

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
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full sm:max-w-2xl max-h-[92vh] sm:max-h-[82vh] bg-white sm:rounded-3xl rounded-t-3xl border border-emerald-100 shadow-2xl overflow-hidden flex flex-col focus:outline-none"
      >
        <header className="px-5 sm:px-7 py-5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-600 mb-1">Aktivitas Sewa</p>
            <h2 id={titleId} className="text-xl sm:text-2xl font-extrabold text-slate-900">History Pemesanan</h2>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={reload} disabled={loading} className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:text-emerald-700 hover:bg-slate-100 transition disabled:opacity-50" aria-label="Muat ulang status pesanan">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" onClick={onClose} className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition" aria-label="Tutup history">
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        <div className="overflow-y-auto p-4 sm:p-7" aria-live="polite">
          {!user ? (
            <p className="py-10 text-center text-sm text-slate-500">Masuk untuk melihat riwayat pemesanan akun Anda.</p>
          ) : loading && !data ? (
            <div className="py-14 flex flex-col items-center gap-3 text-slate-500 text-sm">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" /> Memuat riwayat…
            </div>
          ) : error ? (
            <div role="alert" className="py-10 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
              <p className="text-sm font-semibold text-red-600">{error.message}</p>
              <button type="button" onClick={reload} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold">Coba Lagi</button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-14 px-5 text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
              <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 text-emerald-600 flex items-center justify-center mx-auto mb-4 shadow-sm">
                <CalendarClock className="w-6 h-6" />
              </div>
              <h3 className="font-extrabold text-slate-900 mb-1">Belum ada riwayat pemesanan</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">Pemesanan yang Anda buat saat masuk akan muncul di sini.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((booking) => <BookingCard key={booking.id} booking={booking} onChanged={reload} />)}
            </div>
          )}
        </div>

        {user && items.length > 0 && (
          <footer className="px-5 sm:px-7 py-3 border-t border-slate-100 bg-slate-50/60">
            <p className="text-[10px] text-slate-500 flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Riwayat tersimpan di akun {user.email}
            </p>
          </footer>
        )}
      </section>
    </div>
  );
}
