import { useEffect, useId, useRef, useState } from 'react';
import { X, ShieldCheck, CheckCircle2, User, Phone, MapPin, Calendar, Loader2, AlertCircle, Copy } from 'lucide-react';
import { apiJson } from '../lib/api';
import { useModalA11y } from '../hooks/useModalA11y';
import { useDebounced } from '../hooks/useApi';
import { defaultRange, formatDateTime, formatRupiah, nowWibInput, validateRange } from '../lib/datetime';
import { statusMeta } from '../lib/bookingStatus';

const inputWrap = 'flex items-center bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus-within:ring-2 focus-within:ring-emerald-500/30';
const labelCls = 'text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1';

export default function BookingModal({ vehicle, isOpen, onClose, search, locations = [], user, onBooked, onOpenAuth }) {
  const uid = useId();
  const dialogRef = useModalA11y(isOpen, onClose);
  const initialRange = search?.pickupAt && search?.returnAt ? search : defaultRange();

  const [cityId, setCityId] = useState(search?.cityId || locations[0]?.id || '');
  const [pickupAt, setPickupAt] = useState(initialRange.pickupAt);
  const [returnAt, setReturnAt] = useState(initialRange.returnAt);
  const [withDriver, setWithDriver] = useState(
    vehicle?.type !== 'motor' && (search?.rentalType === 'driver' || vehicle?.fuel === 'Termasuk Supir'),
  );
  const [userName, setUserName] = useState(user?.nama ?? '');
  const [userPhone, setUserPhone] = useState('');
  const [quote, setQuote] = useState({ key: null, data: null, error: null });
  const [submitState, setSubmitState] = useState({ loading: false, error: null, fieldErrors: {} });
  const [booking, setBooking] = useState(null);
  const [copied, setCopied] = useState(false);
  const idempotency = useRef({ key: null, payload: null });

  const rentalType = withDriver ? 'driver' : 'self';
  const rangeError = validateRange(pickupAt, returnAt);
  const quoteParams = vehicle && cityId && !rangeError ? { vehicleId: vehicle.id, cityId, rentalType, pickupAt, returnAt } : null;
  const debouncedParams = useDebounced(quoteParams ? JSON.stringify(quoteParams) : null, 400);
  const quoteKey = quoteParams ? JSON.stringify(quoteParams) : null;
  const quoteReady = quoteKey !== null && debouncedParams === quoteKey;
  const quoteDone = quoteReady && quote.key === quoteKey;

  useEffect(() => {
    if (!isOpen || !debouncedParams) return undefined;
    const controller = new AbortController();
    apiJson('/api/bookings/quote', { method: 'POST', json: JSON.parse(debouncedParams), signal: controller.signal })
      .then((body) => setQuote({ key: debouncedParams, data: body.data, error: null }))
      .catch((error) => {
        if (error?.name !== 'AbortError') setQuote({ key: debouncedParams, data: null, error });
      });
    return () => controller.abort();
  }, [isOpen, debouncedParams]);

  if (!isOpen || !vehicle) return null;

  const quoteLoading = quoteKey !== null && !quoteDone;
  const quoteData = quoteDone ? quote.data : null;
  const quoteError = quoteDone ? quote.error : null;
  const price = quoteData?.priceBreakdown;
  const canSubmit = Boolean(quoteData) && !submitState.loading && userName.trim() && userPhone.trim();
  const supportsDriver = vehicle.type !== 'motor' && vehicle.supportsDriver !== false;
  const supportsSelf = vehicle.supportsSelf !== false;
  const fe = submitState.fieldErrors;

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitState({ loading: true, error: null, fieldErrors: {} });

    const payload = {
      ...quoteParams,
      customer: { name: userName.trim(), phone: userPhone.trim() },
    };
    const serialized = JSON.stringify(payload);
    // Idempotency-Key sama hanya untuk payload yang sama (aman untuk klik ganda / retry jaringan).
    if (idempotency.current.payload !== serialized) {
      idempotency.current = { key: crypto.randomUUID(), payload: serialized };
    }

    try {
      const body = await apiJson('/api/bookings', {
        method: 'POST',
        json: payload,
        headers: { 'Idempotency-Key': idempotency.current.key },
      });
      setBooking(body.data);
      setSubmitState({ loading: false, error: null, fieldErrors: {} });
      onBooked?.(body.data);
    } catch (error) {
      const fieldErrors = {};
      for (const d of error.details ?? []) fieldErrors[d.field] = d.message;
      setSubmitState({ loading: false, error, fieldErrors });
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(`${booking.id}\n${booking.accessToken}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const meta = booking ? statusMeta(booking.status) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        tabIndex={-1}
        className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-emerald-100 relative max-h-[90vh] overflow-y-auto focus:outline-none"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-full text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition"
          aria-label="Tutup jendela pemesanan"
        >
          <X className="w-5 h-5" />
        </button>

        {booking ? (
          <div className="py-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 id={`${uid}-title`} className="text-xl font-extrabold text-slate-900">Pemesanan Diterima</h3>
            <span className={`inline-flex text-[11px] font-bold px-3 py-1 rounded-full border ${meta.cls}`}>
              Status: {meta.label}
            </span>
            <dl className="text-left text-xs bg-slate-50 rounded-2xl border border-slate-100 p-4 space-y-1.5">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Kendaraan</dt><dd className="font-bold text-slate-800 text-right">{booking.vehicle.name}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Ambil</dt><dd className="font-semibold text-slate-800 text-right">{formatDateTime(booking.pickupAt)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Kembali</dt><dd className="font-semibold text-slate-800 text-right">{formatDateTime(booking.returnAt)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Total</dt><dd className="font-extrabold text-emerald-700">{formatRupiah(booking.priceBreakdown.total)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">No. Pesanan</dt><dd className="font-mono text-[10px] text-slate-700 break-all text-right">{booking.id}</dd></div>
            </dl>
            {user ? (
              <p className="text-xs text-slate-500">Pantau status dan batalkan pesanan lewat menu <b>Historis</b>. Tim Rent-Go akan menghubungi WhatsApp Anda.</p>
            ) : booking.accessToken ? (
              <div className="text-xs text-left text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
                <p>Anda memesan tanpa akun. <b>Simpan nomor pesanan dan kode akses</b> ini; kode tidak ditampilkan lagi.</p>
                <p className="font-mono text-[10px] break-all">{booking.accessToken}</p>
                <button type="button" onClick={copyCode} className="inline-flex items-center gap-1.5 font-bold text-amber-900 underline">
                  <Copy className="w-3 h-3" /> {copied ? 'Tersalin' : 'Salin nomor & kode'}
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Pesanan ini sudah tercatat sebelumnya (pengiriman ulang terdeteksi),
                jadi kode akses tidak ditampilkan lagi. Gunakan kode akses dari
                pemesanan pertama lewat menu <b>Cek Pesanan</b>.
              </p>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-full bg-[#12211d] text-white py-3 rounded-2xl text-xs font-bold hover:bg-emerald-900 transition"
            >
              Kembali ke Beranda
            </button>
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 uppercase">
                {vehicle.type === 'motor' ? 'RENTAL MOTOR' : 'RENTAL MOBIL'}
              </span>
              <span className="text-[10px] text-slate-500 font-bold">Tahun {vehicle.year}</span>
            </div>
            <h3 id={`${uid}-title`} className="text-xl font-extrabold text-slate-900 mb-2 pr-10">{vehicle.name}</h3>

            <div className="flex items-center gap-4 bg-slate-50 p-3 rounded-2xl border border-slate-100 mb-5">
              <img src={vehicle.image} alt={vehicle.name} className="w-20 h-14 object-cover rounded-xl" />
              <div className="text-xs">
                <span className="text-slate-500 block text-[10px]">Tarif Harian</span>
                <span className="font-extrabold text-slate-900 text-sm">{formatRupiah(vehicle.price)}</span>
                <span className="text-slate-500 text-[10px]"> {vehicle.priceUnit}</span>
              </div>
            </div>

            <form onSubmit={handleConfirm} className="space-y-4" noValidate>
              <div>
                <label htmlFor={`${uid}-city`} className={labelCls}>Kota Pengambilan</label>
                <div className={inputWrap}>
                  <MapPin className="w-4 h-4 text-slate-500 mr-2" aria-hidden="true" />
                  <select
                    id={`${uid}-city`}
                    value={cityId}
                    onChange={(e) => setCityId(e.target.value)}
                    className="w-full bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                  >
                    {locations.map((l) => <option key={l.id} value={l.id}>{l.city}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor={`${uid}-pickup`} className={labelCls}>Ambil (WIB)</label>
                  <div className={inputWrap}>
                    <Calendar className="w-4 h-4 text-slate-500 mr-2" aria-hidden="true" />
                    <input
                      id={`${uid}-pickup`} type="datetime-local" step={900} min={nowWibInput()}
                      value={pickupAt} onChange={(e) => setPickupAt(e.target.value)}
                      className="w-full bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor={`${uid}-return`} className={labelCls}>Kembali (WIB)</label>
                  <div className={inputWrap}>
                    <Calendar className="w-4 h-4 text-slate-500 mr-2" aria-hidden="true" />
                    <input
                      id={`${uid}-return`} type="datetime-local" step={900} min={pickupAt}
                      value={returnAt} onChange={(e) => setReturnAt(e.target.value)}
                      className="w-full bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
              {rangeError && <p role="alert" className="text-xs font-semibold text-red-600 -mt-2">{rangeError}</p>}

              {vehicle.type !== 'motor' && (
                <div>
                  <label htmlFor={`${uid}-driver`} className={labelCls}>Opsi Supir</label>
                  <select
                    id={`${uid}-driver`}
                    value={withDriver ? 'yes' : 'no'}
                    onChange={(e) => setWithDriver(e.target.value === 'yes')}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  >
                    <option value="no" disabled={!supportsSelf}>Lepas Kunci (Self-Drive)</option>
                    <option value="yes" disabled={!supportsDriver}>
                      {vehicle.fuel === 'Termasuk Supir' ? 'Dengan Supir (sudah termasuk)' : '+ Supir Ramah (+Rp 200rb/hr)'}
                    </option>
                  </select>
                  {fe.rentalType && <p role="alert" className="text-xs text-red-600 mt-1">{fe.rentalType}</p>}
                </div>
              )}

              <div>
                <label htmlFor={`${uid}-name`} className={labelCls}>Nama Pemesan</label>
                <div className={inputWrap}>
                  <User className="w-4 h-4 text-slate-500 mr-2" aria-hidden="true" />
                  <input
                    id={`${uid}-name`} type="text" required autoComplete="name" maxLength={100}
                    value={userName} onChange={(e) => setUserName(e.target.value)}
                    aria-invalid={Boolean(fe['customer.name'])}
                    placeholder="Contoh: Alexander Pratama"
                    className="w-full bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                  />
                </div>
                {fe['customer.name'] && <p role="alert" className="text-xs text-red-600 mt-1">{fe['customer.name']}</p>}
              </div>

              <div>
                <label htmlFor={`${uid}-phone`} className={labelCls}>Nomor WhatsApp</label>
                <div className={inputWrap}>
                  <Phone className="w-4 h-4 text-slate-500 mr-2" aria-hidden="true" />
                  <input
                    id={`${uid}-phone`} type="tel" required autoComplete="tel" inputMode="tel"
                    value={userPhone} onChange={(e) => setUserPhone(e.target.value)}
                    aria-invalid={Boolean(fe['customer.phone'])}
                    placeholder="Contoh: 081234567890"
                    className="w-full bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                  />
                </div>
                {fe['customer.phone'] && <p role="alert" className="text-xs text-red-600 mt-1">{fe['customer.phone']}</p>}
              </div>

              {/* Ketersediaan & harga dari server */}
              <div className="pt-3 border-t border-slate-100 text-xs space-y-1.5" aria-live="polite">
                {rangeError ? (
                  <p className="text-slate-500">Lengkapi jadwal untuk melihat harga.</p>
                ) : quoteLoading ? (
                  <p className="flex items-center gap-2 text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Mengecek ketersediaan & harga…</p>
                ) : quoteError ? (
                  <p role="alert" className="flex items-start gap-2 text-red-600 font-semibold">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-px" /> {quoteError.message}
                  </p>
                ) : price ? (
                  <>
                    <p className="flex items-center gap-1.5 text-emerald-700 font-semibold"><CheckCircle2 className="w-3.5 h-3.5" /> Tersedia untuk jadwal ini</p>
                    <div className="flex justify-between text-slate-500"><span>Sewa ({quoteData.durationDays} Hari)</span><span>{formatRupiah(price.vehicleSubtotal)}</span></div>
                    {price.driverSubtotal > 0 && (
                      <div className="flex justify-between text-slate-500"><span>Layanan Supir</span><span>{formatRupiah(price.driverSubtotal)}</span></div>
                    )}
                    <div className="flex justify-between text-slate-900 font-extrabold text-sm pt-2 border-t border-dashed border-slate-200">
                      <span>Total Pembayaran</span><span className="text-emerald-700">{formatRupiah(price.total)}</span>
                    </div>
                  </>
                ) : null}
              </div>

              {!user && (
                <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-100 rounded-xl p-2.5">
                  Pesanan tanpa akun tidak masuk riwayat.{' '}
                  <button type="button" onClick={() => { onClose(); onOpenAuth?.('login'); }} className="font-bold text-emerald-700 underline">
                    Masuk dulu
                  </button>{' '}agar pesanan tersimpan di akun Anda.
                </p>
              )}

              <div className="flex items-center gap-2 text-[11px] text-slate-500 bg-emerald-50/60 p-2.5 rounded-xl border border-emerald-100">
                <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>Termasuk Proteksi All-Risk & pembatalan gratis hingga 24 jam sebelum penjemputan.</span>
              </div>

              {submitState.error && !Object.keys(fe).length && (
                <p role="alert" className="flex items-start gap-2 text-xs text-red-600 font-semibold">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-px" /> {submitState.error.message}
                </p>
              )}

              <button
                type="submit"
                disabled={!canSubmit}
                className="w-full bg-gradient-to-r from-[#1e5a4a] to-[#173c35] hover:from-[#20564b] hover:to-[#122e28] text-white text-xs sm:text-sm font-bold py-3.5 rounded-2xl shadow-lg shadow-emerald-600/25 transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
              >
                {submitState.loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitState.loading ? 'Mengirim pesanan…' : 'Konfirmasi & Pesan Sekarang'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
