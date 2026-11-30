import { useId, useState } from 'react';
import { AlertCircle, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { apiJson } from '../lib/api';
import { useApi } from '../hooks/useApi';
import { useModalA11y } from '../hooks/useModalA11y';
import { ADMIN_TRANSITIONS, statusMeta } from '../lib/bookingStatus';
import { formatDateTime, formatRupiah } from '../lib/datetime';

const TABS = [
  ['ringkasan', 'Ringkasan'],
  ['kendaraan', 'Kendaraan'],
  ['pemesanan', 'Pemesanan'],
  ['pengguna', 'Pengguna'],
];

const inputCls = 'w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-purple-400/40';

function State({ loading, error, reload, children }) {
  if (loading) return <p className="py-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Memuat…</p>;
  if (error) return (
    <div role="alert" className="py-8 text-center space-y-2">
      <p className="text-sm font-semibold text-red-600">{error.message}</p>
      <button type="button" onClick={reload} className="px-3 py-1.5 bg-purple-600 text-white rounded-lg text-xs font-bold">Coba Lagi</button>
    </div>
  );
  return children;
}

function Pager({ meta, page, setPage }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-3 pt-4 text-xs">
      <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 font-bold disabled:opacity-40">Sebelumnya</button>
      <span className="text-slate-500">Halaman {page} / {meta.totalPages}</span>
      <button type="button" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 font-bold disabled:opacity-40">Berikutnya</button>
    </div>
  );
}

// ---------- Ringkasan ----------
function Overview() {
  const { data, loading, error, reload } = useApi('/api/admin/dashboard');
  const cards = data && [
    ['Klien', data.totals.clients], ['Perental', data.totals.perentals],
    ['Unit mobil', data.totals.cars], ['Mobil tersedia', data.totals.availableCars],
    ['Total pemesanan', data.totals.bookings], ['Sedang berjalan', data.totals.ongoingRentals],
  ];
  return (
    <State loading={loading} error={error} reload={reload}>
      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {cards.map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-slate-200 p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
                <p className="text-2xl font-extrabold text-slate-900">{value}</p>
              </div>
            ))}
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 mb-2">Statistik 6 bulan terakhir</h3>
            {data.monthlyStatistics.length === 0 ? <p className="text-xs text-slate-500">Belum ada data.</p> : (
              <table className="w-full text-xs"><thead><tr className="text-left text-slate-400"><th className="py-1">Bulan</th><th>Pemesanan</th><th className="text-right">Pendapatan</th></tr></thead>
                <tbody>{data.monthlyStatistics.map((m) => (
                  <tr key={m.month} className="border-t border-slate-100"><td className="py-1.5">{m.month}</td><td>{m.bookings}</td><td className="text-right font-semibold">{formatRupiah(m.revenue)}</td></tr>
                ))}</tbody></table>
            )}
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 mb-2">Pemesanan terbaru</h3>
            <ul className="space-y-2">
              {data.recentRentals.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 text-xs border border-slate-100 rounded-xl px-3 py-2">
                  <span className="min-w-0 truncate"><b>{r.vehicle_name}</b> · {r.customer_name} · {r.location_city}</span>
                  <span className={`flex-shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta(r.status).cls}`}>{statusMeta(r.status).label}</span>
                </li>
              ))}
              {data.recentRentals.length === 0 && <li className="text-xs text-slate-500">Belum ada pemesanan.</li>}
            </ul>
          </div>
        </div>
      )}
    </State>
  );
}

// ---------- Kendaraan ----------
const EMPTY_VEHICLE = {
  id: '', name: '', category: 'Mobil', type: 'car', year: '', badge: '', badgeColor: 'blue',
  description: '', image: '', seats: '', transmission: '', fuel: 'Bensin', price: 300000,
  priceUnit: '/ hari', supportsSelf: true, supportsDriver: true, active: true, stocks: [],
};

function VehicleForm({ initial, locations, onSaved, onCancel }) {
  const uid = useId();
  const isNew = !initial;
  const [form, setForm] = useState(() => initial ?? EMPTY_VEHICLE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const stockOf = (locationId) => form.stocks.find((s) => s.locationId === locationId)?.stock ?? 0;
  const setStock = (locationId, value) => setForm((f) => ({
    ...f,
    stocks: [...f.stocks.filter((s) => s.locationId !== locationId), { locationId, stock: Math.max(0, Number(value) || 0) }],
  }));
  const fieldErr = (name) => error?.details?.find((d) => d.field === name)?.message;

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setUploadError('Format harus JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUploadError('Ukuran foto maksimal 2 MB.');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const body = await apiJson('/api/admin/uploads/vehicle-photo', {
        method: 'POST',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      setForm((f) => ({ ...f, image: body.data.url }));
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = {
      ...form,
      price: Number(form.price),
      stocks: form.stocks.filter((s) => s.stock > 0),
    };
    try {
      if (isNew) await apiJson('/api/admin/vehicles', { method: 'POST', json: body });
      else {
        const { id, ...patch } = body; // eslint-disable-line no-unused-vars
        await apiJson(`/api/admin/vehicles/${encodeURIComponent(initial.id)}`, { method: 'PATCH', json: patch });
      }
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const field = (key, label, props = {}) => (
    <div>
      <label htmlFor={`${uid}-${key}`} className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">{label}</label>
      <input id={`${uid}-${key}`} value={form[key] ?? ''} onChange={set(key)} className={inputCls} aria-invalid={Boolean(fieldErr(key))} {...props} />
      {fieldErr(key) && <p role="alert" className="text-[11px] text-red-600 mt-0.5">{fieldErr(key)}</p>}
    </div>
  );

  return (
    <form onSubmit={submit} className="rounded-2xl border border-purple-200 bg-purple-50/30 p-4 space-y-3">
      <h3 className="text-sm font-extrabold text-slate-900">{isNew ? 'Tambah kendaraan' : `Ubah ${initial.name}`}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {field('id', 'ID (slug)', { required: true, disabled: !isNew, placeholder: 'toyota-innova' })}
        {field('name', 'Nama', { required: true, maxLength: 120 })}
        <div>
          <label htmlFor={`${uid}-type`} className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">Jenis</label>
          <select id={`${uid}-type`} value={form.type} onChange={set('type')} className={inputCls}>
            <option value="car">Mobil</option><option value="luxury">Mobil mewah</option><option value="motor">Motor</option>
          </select>
        </div>
        {field('category', 'Kategori (Mobil / Mobil Listrik (EV) / Sewa Motor)', { required: true })}
        {field('price', 'Harga per hari (Rp)', { type: 'number', min: 1000, step: 1000, required: true })}
        {field('year', 'Tahun')}
        {field('seats', 'Kursi')}
        {field('transmission', 'Transmisi')}
        {field('fuel', 'Bahan bakar')}
        {field('badge', 'Badge')}
      </div>
      <div>
        <label htmlFor={`${uid}-file`} className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">Unggah foto (JPG/PNG/WebP, maks 2 MB)</label>
        <input id={`${uid}-file`} type="file" accept="image/jpeg,image/png,image/webp" onChange={onFile} disabled={uploading} className="text-xs" />
        {uploading && <p role="status" className="text-[11px] text-slate-500 mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Mengunggah…</p>}
        {uploadError && <p role="alert" className="text-[11px] text-red-600 mt-1">{uploadError}</p>}
      </div>
      {field('image', 'atau URL foto utama (https://…)', { type: 'url' })}
      {field('fallbackImage', 'URL foto cadangan (opsional)', { type: 'url' })}
      {form.image && <img src={form.image} alt="Pratinjau foto kendaraan" className="h-24 rounded-xl object-cover border border-slate-200" />}
      {field('description', 'Deskripsi')}
      <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={form.supportsSelf} onChange={set('supportsSelf')} /> Lepas kunci</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={form.supportsDriver} onChange={set('supportsDriver')} /> Dengan supir</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={form.active} onChange={set('active')} /> Aktif</label>
      </div>
      <fieldset>
        <legend className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Stok unit per kota (0 = tidak tersedia)</legend>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {locations.map((l) => (
            <label key={l.id} className="flex items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
              <span>{l.city}</span>
              <input type="number" min={0} max={1000} value={stockOf(l.id)} onChange={(e) => setStock(l.id, e.target.value)} className="w-14 text-right border border-slate-200 rounded px-1" aria-label={`Stok di ${l.city}`} />
            </label>
          ))}
        </div>
      </fieldset>
      {error && !error.details?.length && <p role="alert" className="text-xs font-semibold text-red-600">{error.message}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 bg-[#0e0c1f] text-white text-xs font-bold px-4 py-2 rounded-xl disabled:opacity-60">
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Simpan
        </button>
        <button type="button" onClick={onCancel} className="text-xs font-bold text-slate-600 px-3 py-2">Batal</button>
      </div>
    </form>
  );
}

function Vehicles({ locations, onVehicleChanged }) {
  const { data, loading, error, reload } = useApi('/api/admin/vehicles');
  const [editing, setEditing] = useState(null); // null | 'new' | vehicle
  const [actionError, setActionError] = useState(null);

  const toggleActive = async (v) => {
    setActionError(null);
    try {
      if (v.active) await apiJson(`/api/admin/vehicles/${encodeURIComponent(v.id)}`, { method: 'DELETE' });
      else await apiJson(`/api/admin/vehicles/${encodeURIComponent(v.id)}`, { method: 'PATCH', json: { active: true } });
      reload();
      onVehicleChanged?.();
    } catch (err) {
      setActionError(err);
    }
  };

  return (
    <State loading={loading} error={error} reload={reload}>
      <div className="space-y-4">
        {editing ? (
          <VehicleForm
            key={editing === 'new' ? 'new' : editing.id}
            initial={editing === 'new' ? null : editing}
            locations={locations}
            onCancel={() => setEditing(null)}
            onSaved={() => { setEditing(null); reload(); onVehicleChanged?.(); }}
          />
        ) : (
          <button type="button" onClick={() => setEditing('new')} className="inline-flex items-center gap-1.5 bg-purple-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl">
            <Plus className="w-3.5 h-3.5" /> Tambah kendaraan
          </button>
        )}
        {actionError && <p role="alert" className="text-xs font-semibold text-red-600">{actionError.message}</p>}
        <ul className="space-y-2">
          {(data ?? []).map((v) => (
            <li key={v.id} className={`flex items-center gap-3 border border-slate-200 rounded-xl p-3 ${v.active ? '' : 'opacity-60'}`}>
              {v.image ? <img src={v.image} alt="" className="w-14 h-10 object-cover rounded-lg bg-slate-100" /> : <div className="w-14 h-10 rounded-lg bg-slate-100" />}
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-extrabold text-slate-900 truncate">{v.name}</p>
                <p className="text-slate-500">{formatRupiah(v.price)} · {v.category} · stok {v.stocks.reduce((n, s) => n + s.stock, 0)}{v.active ? '' : ' · nonaktif'}</p>
              </div>
              <button type="button" onClick={() => setEditing(v)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100" aria-label={`Ubah ${v.name}`}><Pencil className="w-4 h-4" /></button>
              <button type="button" onClick={() => toggleActive(v)} className={`p-2 rounded-lg hover:bg-slate-100 ${v.active ? 'text-red-500' : 'text-emerald-600'}`} aria-label={v.active ? `Nonaktifkan ${v.name}` : `Aktifkan ${v.name}`}>
                {v.active ? <Trash2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </State>
  );
}

// ---------- Pemesanan ----------
function Bookings() {
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useApi(`/api/admin/bookings?page=${page}&limit=10`);
  const [actionError, setActionError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const change = async (booking, status) => {
    if (!status) return;
    let reason;
    if (status === 'cancelled' || status === 'rejected') {
      reason = window.prompt('Alasan (opsional):', '') ?? undefined;
      if (reason === undefined) return;
    }
    setBusyId(booking.id);
    setActionError(null);
    try {
      await apiJson(`/api/admin/bookings/${booking.id}/status`, { method: 'PATCH', json: { status, reason } });
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <State loading={loading && !data} error={error} reload={reload}>
      <div className="space-y-3">
        {actionError && <p role="alert" className="text-xs font-semibold text-red-600">{actionError.message}</p>}
        {(data ?? []).length === 0 && <p className="text-sm text-slate-500">Belum ada pemesanan.</p>}
        {(data ?? []).map((b) => {
          const next = ADMIN_TRANSITIONS[b.status] ?? [];
          return (
            <article key={b.id} className="border border-slate-200 rounded-xl p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-extrabold text-slate-900 truncate">{b.vehicle_name} · {b.location_city}</p>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta(b.status).cls}`}>{statusMeta(b.status).label}</span>
              </div>
              <p className="text-slate-500">{b.customer_name} · {b.customer_phone} · {formatRupiah(b.total)}</p>
              <p className="text-slate-500">{formatDateTime(b.pickup_at)} → {formatDateTime(b.return_at)}</p>
              {next.length > 0 && (
                <div className="flex items-center gap-2 pt-1">
                  <label htmlFor={`st-${b.id}`} className="font-bold text-slate-600">Ubah status:</label>
                  <select id={`st-${b.id}`} disabled={busyId === b.id} value="" onChange={(e) => change(b, e.target.value)} className="border border-slate-200 rounded-lg px-2 py-1">
                    <option value="">Pilih…</option>
                    {next.map((s) => <option key={s} value={s}>{statusMeta(s).label}</option>)}
                  </select>
                  {busyId === b.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                </div>
              )}
            </article>
          );
        })}
        <Pager meta={meta} page={page} setPage={setPage} />
      </div>
    </State>
  );
}

// ---------- Pengguna ----------
function Users({ currentUserId }) {
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useApi(`/api/admin/users?page=${page}&limit=10`);
  const [actionError, setActionError] = useState(null);

  const changeRole = async (user, role) => {
    setActionError(null);
    try {
      await apiJson(`/api/admin/users/${user.id}/role`, { method: 'PATCH', json: { role } });
      reload();
    } catch (err) {
      setActionError(err);
    }
  };

  return (
    <State loading={loading && !data} error={error} reload={reload}>
      <div className="space-y-2">
        {actionError && <p role="alert" className="text-xs font-semibold text-red-600">{actionError.message}</p>}
        {(data ?? []).map((u) => (
          <div key={u.id} className="flex items-center justify-between gap-3 border border-slate-200 rounded-xl p-3 text-xs">
            <div className="min-w-0"><p className="font-extrabold text-slate-900 truncate">{u.nama}</p><p className="text-slate-500 truncate">{u.email}</p></div>
            <select aria-label={`Role ${u.nama}`} value={u.role} disabled={u.id === currentUserId} onChange={(e) => changeRole(u, e.target.value)} className="border border-slate-200 rounded-lg px-2 py-1">
              <option value="client">client</option><option value="perental">perental</option><option value="admin">admin</option>
            </select>
          </div>
        ))}
        <Pager meta={meta} page={page} setPage={setPage} />
      </div>
    </State>
  );
}

export default function AdminPanel({ isOpen, onClose, user, locations, onVehicleChanged }) {
  const titleId = useId();
  const dialogRef = useModalA11y(isOpen, onClose);
  const [tab, setTab] = useState('ringkasan');
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="w-full sm:max-w-4xl max-h-[94vh] bg-white sm:rounded-3xl rounded-t-3xl border border-purple-100 shadow-2xl overflow-hidden flex flex-col focus:outline-none">
        <header className="px-5 sm:px-7 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 id={titleId} className="text-xl font-extrabold text-slate-900">Dashboard Admin</h2>
          <button type="button" onClick={onClose} className="w-10 h-10 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100" aria-label="Tutup dashboard admin"><X className="w-5 h-5" /></button>
        </header>
        <div role="tablist" aria-label="Menu admin" className="px-5 sm:px-7 pt-3 flex gap-1.5 overflow-x-auto border-b border-slate-100">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} onClick={() => setTab(id)}
              className={`whitespace-nowrap px-4 py-2 text-xs font-bold rounded-t-xl border-b-2 ${tab === id ? 'border-purple-600 text-purple-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{label}</button>
          ))}
        </div>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="overflow-y-auto p-5 sm:p-7">
          {tab === 'ringkasan' && <Overview />}
          {tab === 'kendaraan' && <Vehicles locations={locations} onVehicleChanged={onVehicleChanged} />}
          {tab === 'pemesanan' && <Bookings />}
          {tab === 'pengguna' && <Users currentUserId={user?.id} />}
        </div>
      </section>
    </div>
  );
}
