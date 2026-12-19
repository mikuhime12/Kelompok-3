import { useState } from 'react';
import { Ban, Eye, Loader2, Search, UserCheck, X } from 'lucide-react';
import { apiJson } from '../../lib/api';
import { useApi, useDebounced } from '../../hooks/useApi';
import { statusMeta } from '../../lib/bookingStatus';
import { formatDateTime, formatRupiah } from '../../lib/datetime';
import { accountStatusMeta, cardCls, ghostBtnCls, initials, inputCls, paymentMeta, roleMeta } from './shared';
import { Badge, Pager, State } from './ui';

function UserDetail({ userId, canManage, currentUserId, onClose, onChanged }) {
  const { data, loading, error, reload } = useApi(`/api/admin/users/${userId}`);
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState(null);

  const act = async (kind, body) => {
    setBusy(kind);
    setActionError(null);
    try {
      await apiJson(`/api/admin/users/${userId}/${kind}`, { method: 'PATCH', json: body });
      reload();
      onChanged();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label="Detail pengguna"
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white sm:rounded-3xl rounded-t-3xl border border-purple-100 shadow-2xl p-6">
        <div className="flex items-start justify-between gap-3 mb-4">
          <h3 className="text-base font-extrabold text-slate-900">Detail Pengguna</h3>
          <button type="button" onClick={onClose} aria-label="Tutup detail"
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <State loading={loading} error={error} reload={reload}>
          {data && (
            <div className="space-y-5">
              <div className="flex items-center gap-4">
                <span className="w-14 h-14 rounded-2xl bg-[#173c35] text-[#d5f36a] text-lg font-extrabold flex items-center justify-center">
                  {initials(data.nama)}
                </span>
                <div className="min-w-0">
                  <p className="font-extrabold text-slate-900 truncate">{data.nama}</p>
                  <p className="text-xs text-slate-500 truncate">{data.email}</p>
                  <div className="flex gap-1.5 mt-1.5">
                    <Badge cls={roleMeta(data.role).cls}>{roleMeta(data.role).label}</Badge>
                    <Badge cls={accountStatusMeta(data.account_status).cls}>
                      {accountStatusMeta(data.account_status).label}
                    </Badge>
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                {[
                  ['No. HP', data.phone || '-'],
                  ['Terdaftar', formatDateTime(data.created_at)],
                  ['Total transaksi', data.booking_count],
                  ['Total dibayar', formatRupiah(data.total_paid)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-2xl bg-[#faf9fe] border border-purple-100 p-3">
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</dt>
                    <dd className="mt-1 font-bold text-slate-800">{value}</dd>
                  </div>
                ))}
              </dl>

              {canManage && (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="detail-role" className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                      Pengelolaan akses (role)
                    </label>
                    <select id="detail-role" value={data.role} disabled={data.id === currentUserId || busy === 'role'}
                      onChange={(e) => act('role', { role: e.target.value })} className={inputCls}>
                      <option value="client">Klien — hanya memakai aplikasi</option>
                      <option value="perental">Perental — akses terbatas halaman admin</option>
                      <option value="admin">Admin — akses penuh</option>
                    </select>
                    {data.id === currentUserId && (
                      <p className="text-[11px] text-slate-400 mt-1">Role akun sendiri tidak dapat diubah.</p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={data.id === currentUserId || Boolean(busy)}
                    onClick={() => act('status', { status: data.account_status === 'active' ? 'suspended' : 'active' })}
                    className={data.account_status === 'active'
                      ? 'inline-flex items-center gap-1.5 bg-red-50 border border-red-200 text-red-700 text-xs font-bold px-4 py-2.5 rounded-xl disabled:opacity-50'
                      : 'inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold px-4 py-2.5 rounded-xl disabled:opacity-50'}
                  >
                    {busy === 'status' ? <Loader2 className="w-4 h-4 animate-spin" />
                      : data.account_status === 'active' ? <Ban className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                    {data.account_status === 'active' ? 'Nonaktifkan akun' : 'Aktifkan kembali akun'}
                  </button>
                  {actionError && <p role="alert" className="text-xs font-semibold text-red-600">{actionError.message}</p>}
                </div>
              )}

              <div>
                <h4 className="text-xs font-extrabold text-slate-900 mb-2">Transaksi Terakhir</h4>
                <ul className="space-y-2">
                  {data.recentBookings.map((b) => (
                    <li key={b.id} className="flex items-center gap-2 text-xs border border-slate-100 rounded-xl px-3 py-2">
                      <span className="min-w-0 flex-1 truncate"><b>{b.vehicle_name}</b> · {b.location_city}</span>
                      <span className="font-bold text-slate-800 whitespace-nowrap">{formatRupiah(b.total)}</span>
                      <Badge cls={statusMeta(b.status).cls}>{statusMeta(b.status).label}</Badge>
                      <Badge cls={paymentMeta(b.payment_status).cls}>{paymentMeta(b.payment_status).label}</Badge>
                    </li>
                  ))}
                  {data.recentBookings.length === 0 && (
                    <li className="text-xs text-slate-500">Pengguna ini belum pernah bertransaksi.</li>
                  )}
                </ul>
              </div>
            </div>
          )}
        </State>
      </section>
    </div>
  );
}

export default function UsersSection({ permissions, currentUserId }) {
  const canManage = permissions.includes('users.manage');
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [detailId, setDetailId] = useState(null);
  const debounced = useDebounced(query, 350);

  const params = new URLSearchParams({ page: String(page), limit: '10' });
  if (role) params.set('role', role);
  if (status) params.set('status', status);
  if (debounced.trim()) params.set('q', debounced.trim());
  const { data, meta, loading, error, reload } = useApi(`/api/admin/users?${params.toString()}`);

  const resetPage = (setter) => (e) => { setter(e.target.value); setPage(1); };

  return (
    <div className="space-y-4">
      <div className={`${cardCls} p-4 flex flex-col md:flex-row gap-3`}>
        <label className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={query} onChange={resetPage(setQuery)} placeholder="Cari nama, email, atau no. HP…"
            className={`${inputCls} pl-9`} aria-label="Cari pengguna" />
        </label>
        <select value={role} onChange={resetPage(setRole)} className={`${inputCls} md:w-44`} aria-label="Filter role">
          <option value="">Semua role</option>
          <option value="admin">Admin</option>
          <option value="perental">Perental</option>
          <option value="client">Klien</option>
        </select>
        <select value={status} onChange={resetPage(setStatus)} className={`${inputCls} md:w-48`} aria-label="Filter status akun">
          <option value="">Semua status akun</option>
          <option value="active">Aktif</option>
          <option value="suspended">Dinonaktifkan</option>
        </select>
      </div>

      <State loading={loading && !data} error={error} reload={reload}>
        <div className={`${cardCls} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  <th className="px-5 py-3">Pengguna</th>
                  <th className="px-3 py-3">Role</th>
                  <th className="px-3 py-3">Status Akun</th>
                  <th className="px-3 py-3 text-right">Transaksi</th>
                  <th className="px-3 py-3 text-right">Total Dibayar</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((u) => (
                  <tr key={u.id} className="border-b border-slate-50 hover:bg-[#faf9fe]">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-full bg-purple-50 text-purple-700 text-xs font-extrabold flex items-center justify-center flex-shrink-0">
                          {initials(u.nama)}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-bold text-slate-800 truncate">{u.nama}</span>
                          <span className="block text-xs text-slate-500 truncate">{u.email}{u.phone ? ` · ${u.phone}` : ''}</span>
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3"><Badge cls={roleMeta(u.role).cls}>{roleMeta(u.role).label}</Badge></td>
                    <td className="px-3 py-3"><Badge cls={accountStatusMeta(u.account_status).cls}>{accountStatusMeta(u.account_status).label}</Badge></td>
                    <td className="px-3 py-3 text-right font-semibold text-slate-700">{u.booking_count}</td>
                    <td className="px-3 py-3 text-right font-semibold text-slate-700 whitespace-nowrap">{formatRupiah(u.total_paid)}</td>
                    <td className="px-5 py-3 text-right">
                      <button type="button" onClick={() => setDetailId(u.id)} className={ghostBtnCls}>
                        <Eye className="w-3.5 h-3.5" /> Detail
                      </button>
                    </td>
                  </tr>
                ))}
                {(data ?? []).length === 0 && (
                  <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">Tidak ada pengguna yang cocok.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <Pager meta={meta} page={page} setPage={setPage} />
      </State>

      {detailId != null && (
        <UserDetail
          key={detailId}
          userId={detailId}
          canManage={canManage}
          currentUserId={currentUserId}
          onClose={() => setDetailId(null)}
          onChanged={reload}
        />
      )}
    </div>
  );
}
