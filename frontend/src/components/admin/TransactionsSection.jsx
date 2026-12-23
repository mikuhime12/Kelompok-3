import { useState } from 'react';
import { Eye, FileSpreadsheet, FileText, Loader2, Search, X } from 'lucide-react';
import { apiJson } from '../../lib/api';
import { useApi, useDebounced } from '../../hooks/useApi';
import { useModalA11y } from '../../hooks/useModalA11y';
import { ADMIN_TRANSITIONS, paymentTransitions, statusMeta } from '../../lib/bookingStatus';
import { formatDateTime, formatRupiah } from '../../lib/datetime';
import { downloadTransactionsExcel, printTransactionsReport } from '../../lib/exportReport';
import { cardCls, ghostBtnCls, inputCls, labelCls, paymentLabel, paymentMeta, primaryBtnCls } from './shared';
import { Badge, Pager, State } from './ui';

const PAYMENT_METHODS = ['Transfer Bank', 'QRIS', 'E-Wallet', 'Kartu Kredit', 'Tunai'];
const PAYMENT_ACTION_LABEL = {
  paid: 'Catat lunas',
  refunded: 'Catat refund',
  unpaid: 'Batalkan pencatatan lunas (koreksi)',
};
const ENTRY_LABEL = {
  payment: 'Pembayaran',
  refund: 'Refund',
  reversal: 'Pembalikan',
  legacy_unverified: 'Lunas lama belum terverifikasi',
};

function DetailRow({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 border-b border-slate-50 text-xs">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-semibold text-slate-800 text-right break-all">{value}</dd>
    </div>
  );
}

function TransactionDetail({ transactionId, canManage, onClose, onChanged }) {
  const dialogRef = useModalA11y(true, onClose);
  const { data, loading, error, reload } = useApi(`/api/admin/bookings/${transactionId}`);
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState(null);
  const [payTarget, setPayTarget] = useState('');
  const [method, setMethod] = useState('Transfer Bank');
  const [reference, setReference] = useState('');
  const [paidAt, setPaidAt] = useState('');
  const [note, setNote] = useState('');

  const act = async (kind, body) => {
    setBusy(kind);
    setActionError(null);
    try {
      await apiJson(`/api/admin/bookings/${transactionId}/${kind}`, { method: 'PATCH', json: body });
      reload();
      onChanged();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy('');
    }
  };

  const changeStatus = (status) => {
    if (!status) return;
    let reason;
    if (status === 'cancelled' || status === 'rejected') {
      reason = window.prompt('Alasan (opsional):', '') ?? undefined;
      if (reason === undefined) return;
    }
    act('status', { status, reason });
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Detail transaksi"
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white sm:rounded-3xl rounded-t-3xl border border-emerald-100 shadow-2xl p-6">
        <div className="flex items-start justify-between gap-3 mb-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Detail Laporan Transaksi</h3>
            <p className="text-[11px] text-slate-500 break-all">{transactionId}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup detail"
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 flex-shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>
        <State loading={loading} error={error} reload={reload}>
          {data && (
            <div className="space-y-4">
              <div className="flex gap-1.5">
                <Badge cls={statusMeta(data.status).cls}>{statusMeta(data.status).label}</Badge>
                <Badge cls={paymentMeta(data.payment_status).cls}>{paymentLabel(data)}</Badge>
              </div>
              <dl>
                <DetailRow label="Pelanggan" value={`${data.customer_name} · ${data.customer_phone}`} />
                {data.account_email && <DetailRow label="Akun" value={`${data.account_name} (${data.account_email})`} />}
                <DetailRow label="Mobil" value={`${data.vehicle_name} · ${data.location_city}`} />
                <DetailRow label="Tipe sewa" value={data.rental_type === 'driver' ? 'Dengan supir' : 'Lepas kunci'} />
                <DetailRow label="Ambil" value={formatDateTime(data.pickup_at)} />
                <DetailRow label="Kembali" value={formatDateTime(data.return_at)} />
                <DetailRow label="Durasi" value={`${data.duration_days} hari`} />
                <DetailRow label="Subtotal mobil" value={formatRupiah(data.vehicle_subtotal)} />
                <DetailRow label="Subtotal supir" value={formatRupiah(data.driver_subtotal)} />
                <DetailRow label="Diskon" value={`- ${formatRupiah(data.discount)}`} />
                <div className="flex items-center justify-between py-3 text-sm">
                  <dt className="font-extrabold text-slate-900">Total</dt>
                  <dd className="font-extrabold text-emerald-700">{formatRupiah(data.total)}</dd>
                </div>
                <DetailRow label="Metode pembayaran" value={data.payment_method || '-'} />
                {data.payment_reference && <DetailRow label="Referensi pembayaran" value={data.payment_reference} />}
                {data.paid_at && <DetailRow label="Dibayar pada" value={formatDateTime(data.paid_at)} />}
                {data.status === 'pending_confirmation' && data.pending_expires_at && (
                  <DetailRow label="Batas konfirmasi/pembayaran" value={formatDateTime(data.pending_expires_at)} />
                )}
                <DetailRow label="Dipesan pada" value={formatDateTime(data.created_at)} />
                {data.cancel_reason && <DetailRow label="Alasan batal/tolak" value={data.cancel_reason} />}
              </dl>

              {canManage && (
                <div className="rounded-2xl bg-[#f4f5ef] border border-emerald-100 p-4 space-y-3">
                  {(ADMIN_TRANSITIONS[data.status] ?? []).length > 0 && (
                    <div>
                      <label htmlFor="detail-status" className={labelCls}>Ubah status transaksi</label>
                      <select id="detail-status" value="" disabled={busy === 'status'}
                        onChange={(e) => changeStatus(e.target.value)} className={inputCls}>
                        <option value="">Pilih status berikutnya…</option>
                        {ADMIN_TRANSITIONS[data.status].map((s) => (
                          <option key={s} value={s}>{statusMeta(s).label}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {paymentTransitions(data).length > 0 ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="detail-payment" className={labelCls}>Tindakan pembayaran</label>
                          <select id="detail-payment" value={payTarget} disabled={busy === 'payment'}
                            onChange={(e) => setPayTarget(e.target.value)} className={inputCls}>
                            <option value="">Pilih tindakan…</option>
                            {paymentTransitions(data).map((t) => (
                              <option key={t} value={t}>
                                {t === 'paid' && data.payment_status === 'paid'
                                  ? 'Verifikasi ulang pembayaran lama'
                                  : PAYMENT_ACTION_LABEL[t]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="detail-method" className={labelCls}>Metode pembayaran</label>
                          <select id="detail-method" value={method} disabled={busy === 'payment' || payTarget === 'unpaid'}
                            onChange={(e) => setMethod(e.target.value)} className={inputCls}>
                            {PAYMENT_METHODS.map((m) => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      {payTarget && payTarget !== 'unpaid' && (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="detail-reference" className={labelCls}>
                              Referensi{method === 'Tunai' ? ' (opsional)' : ' (wajib)'}
                            </label>
                            <input id="detail-reference" value={reference} maxLength={100}
                              onChange={(e) => setReference(e.target.value)}
                              placeholder="No. transaksi / transfer" className={inputCls} />
                          </div>
                          <div>
                            <label htmlFor="detail-paid-at" className={labelCls}>Waktu bayar (opsional)</label>
                            <input id="detail-paid-at" type="datetime-local" value={paidAt}
                              onChange={(e) => setPaidAt(e.target.value)} className={inputCls} />
                          </div>
                        </div>
                      )}
                      {payTarget === 'unpaid' && (
                        <div>
                          <label htmlFor="detail-note" className={labelCls}>Alasan pembalikan (wajib)</label>
                          <input id="detail-note" value={note} maxLength={500}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="Mis. salah catat, bukti tidak cocok" className={inputCls} />
                        </div>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Jumlah tercatat {formatRupiah(data.total)} (lunas penuh) beserta pelaku admin
                        di riwayat pembayaran. Booking belum lunas tidak bisa ongoing/selesai.
                      </p>
                      <button type="button" disabled={!payTarget || busy === 'payment'}
                        onClick={() => act('payment', {
                          paymentStatus: payTarget,
                          paymentMethod: method,
                          amount: data.total,
                          reference: reference.trim() || undefined,
                          paidAt: paidAt ? new Date(paidAt).toISOString() : undefined,
                          note: note.trim() || undefined,
                        })}
                        className={primaryBtnCls}>
                        Simpan pembayaran
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Tidak ada tindakan pembayaran yang sah untuk status ini.
                    </p>
                  )}
                  {busy && (
                    <p role="status" className="text-xs text-slate-500 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Menyimpan…
                    </p>
                  )}
                  {actionError && <p role="alert" className="text-xs font-semibold text-red-600">{actionError.message}</p>}
                </div>
              )}

              {(data.payments ?? []).length > 0 && (
                <div>
                  <h4 className="text-xs font-extrabold text-slate-900 mb-2">Riwayat Pembayaran (audit)</h4>
                  <ul className="space-y-2">
                    {data.payments.map((pay) => (
                      <li key={pay.id} className="rounded-xl border border-slate-100 bg-white px-3 py-2 text-xs">
                        <span className="font-bold text-slate-800">{ENTRY_LABEL[pay.entry_type] ?? pay.entry_type}</span>
                        {' · '}{formatRupiah(pay.amount)}
                        {pay.method && <> · {pay.method}</>}
                        {pay.reference && <> · ref {pay.reference}</>}
                        <span className="block text-slate-500">
                          {pay.paid_at ? `Dibayar ${formatDateTime(pay.paid_at)} · ` : 'Waktu bayar tidak diketahui · '}
                          dicatat {formatDateTime(pay.created_at)}
                          {pay.recorded_by_label && <> oleh {pay.recorded_by_label}</>}
                        </span>
                        {pay.note && <span className="block text-slate-500">{pay.note}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </State>
      </section>
    </div>
  );
}

export default function TransactionsSection({ permissions }) {
  const canManage = permissions.includes('transactions.manage');
  const canExport = permissions.includes('reports.export');
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [detailId, setDetailId] = useState(null);
  const [exporting, setExporting] = useState('');
  const [exportError, setExportError] = useState(null);
  const debounced = useDebounced(query, 350);

  const filterParams = () => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (paymentStatus) params.set('paymentStatus', paymentStatus);
    if (debounced.trim()) params.set('q', debounced.trim());
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return params;
  };
  const listParams = filterParams();
  listParams.set('page', String(page));
  listParams.set('limit', '10');
  const { data, meta, loading, error, reload } = useApi(`/api/admin/bookings?${listParams.toString()}`);

  const resetPage = (setter) => (e) => { setter(e.target.value); setPage(1); };

  const exportReport = async (kind) => {
    setExporting(kind);
    setExportError(null);
    try {
      // Laporan berpaginasi: ambil semua halaman agar ekspor tidak
      // terpotong diam-diam; berhenti dengan peringatan bila terlalu besar.
      const params = filterParams();
      params.set('limit', '1000');
      let report = null;
      for (let page = 1; page <= 100; page += 1) {
        params.set('page', String(page));
        const body = await apiJson(`/api/admin/reports/transactions?${params.toString()}`);
        if (!report) report = body.data;
        else report.rows.push(...body.data.rows);
        report.meta = body.data.meta;
        if (!body.data.meta?.truncated) break;
        if (page === 100) {
          throw new Error('Laporan lebih dari 100.000 baris; persempit filter tanggal/status lalu ekspor lagi.');
        }
      }
      if (kind === 'excel') downloadTransactionsExcel(report);
      else if (!printTransactionsReport(report)) {
        setExportError(new Error('Jendela cetak diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.'));
      }
    } catch (err) {
      setExportError(err);
    } finally {
      setExporting('');
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${cardCls} p-4 space-y-3`}>
        <div className="flex flex-col lg:flex-row gap-3">
          <label className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={query} onChange={resetPage(setQuery)}
              placeholder="Cari pelanggan, no. HP, mobil, atau ID transaksi…"
              className={`${inputCls} pl-9`} aria-label="Cari transaksi" />
          </label>
          {canExport && (
            <div className="flex gap-2">
              <button type="button" disabled={Boolean(exporting)} onClick={() => exportReport('excel')} className={primaryBtnCls}>
                {exporting === 'excel' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
                Ekspor Excel
              </button>
              <button type="button" disabled={Boolean(exporting)} onClick={() => exportReport('pdf')} className={ghostBtnCls}>
                {exporting === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                Cetak / PDF
              </button>
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <select value={status} onChange={resetPage(setStatus)} className={inputCls} aria-label="Filter status transaksi">
            <option value="">Semua status transaksi</option>
            {Object.keys(ADMIN_TRANSITIONS).map((s) => (
              <option key={s} value={s}>{statusMeta(s).label}</option>
            ))}
          </select>
          <select value={paymentStatus} onChange={resetPage(setPaymentStatus)} className={inputCls} aria-label="Filter status pembayaran">
            <option value="">Semua pembayaran</option>
            <option value="unpaid">Belum Dibayar</option>
            <option value="paid">Lunas</option>
            <option value="refunded">Dikembalikan</option>
          </select>
          <label className="text-xs text-slate-500 flex items-center gap-2">
            Dari
            <input type="date" value={from} onChange={resetPage(setFrom)} className={inputCls} aria-label="Tanggal mulai" />
          </label>
          <label className="text-xs text-slate-500 flex items-center gap-2">
            Sampai
            <input type="date" value={to} onChange={resetPage(setTo)} className={inputCls} aria-label="Tanggal akhir" />
          </label>
        </div>
        {exportError && <p role="alert" className="text-xs font-semibold text-red-600">{exportError.message}</p>}
        <p className="text-[11px] text-slate-500">
          Ekspor Excel (.xlsx) dan cetak/PDF memakai filter yang sedang aktif dan mengambil seluruh halaman laporan.
        </p>
      </div>

      <State loading={loading && !data} error={error} reload={reload}>
        <div className={`${cardCls} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3">Transaksi</th>
                  <th className="px-3 py-3">Jadwal Sewa</th>
                  <th className="px-3 py-3 text-right">Total</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Pembayaran</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((b) => (
                  <tr key={b.id} className="border-b border-slate-50 hover:bg-[#f4f5ef]">
                    <td className="px-5 py-3">
                      <span className="block font-bold text-slate-800">{b.vehicle_name} · {b.location_city}</span>
                      <span className="block text-xs text-slate-500">{b.customer_name} · {b.customer_phone}</span>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {formatDateTime(b.pickup_at)}<br />→ {formatDateTime(b.return_at)}
                    </td>
                    <td className="px-3 py-3 text-right font-extrabold text-slate-900 whitespace-nowrap">{formatRupiah(b.total)}</td>
                    <td className="px-3 py-3"><Badge cls={statusMeta(b.status).cls}>{statusMeta(b.status).label}</Badge></td>
                    <td className="px-3 py-3">
                      <Badge cls={paymentMeta(b.payment_status).cls}>{paymentLabel(b)}</Badge>
                      {b.payment_method && <span className="block text-[11px] text-slate-500 mt-1">{b.payment_method}</span>}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button type="button" onClick={() => setDetailId(b.id)} className={ghostBtnCls}>
                        <Eye className="w-3.5 h-3.5" /> Detail
                      </button>
                    </td>
                  </tr>
                ))}
                {(data ?? []).length === 0 && (
                  <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">Tidak ada transaksi yang cocok.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <Pager meta={meta} page={page} setPage={setPage} />
      </State>

      {detailId && (
        <TransactionDetail
          key={detailId}
          transactionId={detailId}
          canManage={canManage}
          onClose={() => setDetailId(null)}
          onChanged={reload}
        />
      )}
    </div>
  );
}
