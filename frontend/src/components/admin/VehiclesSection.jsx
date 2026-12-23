import { useMemo, useState } from 'react';
import { CarFront, Pencil, Plus, Search, Trash2, Undo2 } from 'lucide-react';
import { apiJson } from '../../lib/api';
import { useApi } from '../../hooks/useApi';
import { formatRupiah } from '../../lib/datetime';
import VehicleForm from './VehicleForm';
import { cardCls, ghostBtnCls, inputCls, primaryBtnCls } from './shared';
import { Badge, State } from './ui';

export default function VehiclesSection({ permissions, locations }) {
  const canManage = permissions.includes('vehicles.manage');
  const { data, loading, error, reload } = useApi('/api/admin/vehicles');
  const [editing, setEditing] = useState(null); // null | 'new' | vehicle
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('mobil'); // mobil | motor | semua
  const [showInactive, setShowInactive] = useState(true);
  const [actionError, setActionError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const vehicles = useMemo(() => (data ?? []).filter((v) => {
    if (kind === 'mobil' && !['car', 'luxury'].includes(v.type)) return false;
    if (kind === 'motor' && v.type !== 'motor') return false;
    if (!showInactive && !v.active) return false;
    const q = query.trim().toLowerCase();
    return !q || v.name.toLowerCase().includes(q) || v.category.toLowerCase().includes(q);
  }), [data, kind, showInactive, query]);

  const remove = async (vehicle) => {
    if (!window.confirm(
      `Hapus ${vehicle.name} dari daftar produk? Kendaraan dinonaktifkan sehingga riwayat transaksi tetap utuh dan dapat diaktifkan kembali.`,
    )) return;
    setBusyId(vehicle.id);
    setActionError(null);
    try {
      await apiJson(`/api/admin/vehicles/${encodeURIComponent(vehicle.id)}`, { method: 'DELETE' });
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  };

  const reactivate = async (vehicle) => {
    setBusyId(vehicle.id);
    setActionError(null);
    try {
      await apiJson(`/api/admin/vehicles/${encodeURIComponent(vehicle.id)}`, {
        method: 'PATCH', json: { active: true },
      });
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <State loading={loading && !data} error={error} reload={reload}>
      <div className="space-y-4">
        <div className={`${cardCls} p-4 flex flex-col lg:flex-row gap-3`}>
          <label className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama atau kategori mobil…" className={`${inputCls} pl-9`} aria-label="Cari kendaraan" />
          </label>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={`${inputCls} lg:w-44`} aria-label="Filter jenis kendaraan">
            <option value="mobil">Produk mobil</option>
            <option value="motor">Motor</option>
            <option value="semua">Semua kendaraan</option>
          </select>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 px-1">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)}
              className="w-4 h-4 accent-emerald-600" />
            Tampilkan nonaktif
          </label>
          {canManage && !editing && (
            <button type="button" onClick={() => setEditing('new')} className={primaryBtnCls}>
              <Plus className="w-4 h-4" /> Tambah Mobil
            </button>
          )}
        </div>

        {editing && (
          <VehicleForm
            key={editing === 'new' ? 'new' : editing.id}
            initial={editing === 'new' ? null : editing}
            locations={locations}
            onCancel={() => setEditing(null)}
            onSaved={() => { setEditing(null); reload(); }}
          />
        )}
        {actionError && <p role="alert" className="text-xs font-semibold text-red-600">{actionError.message}</p>}

        <p className="text-xs text-slate-500">{vehicles.length} produk ditampilkan</p>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {vehicles.map((v) => {
            const stock = v.stocks.reduce((n, s) => n + s.stock, 0);
            return (
              <article key={v.id} className={`${cardCls} overflow-hidden ${v.active ? '' : 'opacity-70'}`}>
                <div className="relative h-36 bg-slate-100">
                  {v.image
                    ? <img
                      src={v.image}
                      alt={v.name}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      onError={(e) => {
                        if (v.fallbackImage && e.currentTarget.src !== v.fallbackImage) {
                          e.currentTarget.src = v.fallbackImage;
                        }
                      }}
                    />
                    : (
                      <div className="w-full h-full flex items-center justify-center text-slate-300">
                        <CarFront className="w-12 h-12" />
                      </div>
                    )}
                  <span className="absolute top-3 left-3">
                    <Badge cls={v.active
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'}>
                      {v.active ? 'Aktif' : 'Nonaktif'}
                    </Badge>
                  </span>
                  {v.badge && (
                    <span className="absolute top-3 right-3">
                      <Badge cls="bg-white/90 text-emerald-700 border-emerald-200">{v.badge}</Badge>
                    </span>
                  )}
                </div>
                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-extrabold text-slate-900 truncate">{v.name}</h3>
                      <p className="text-xs text-slate-500">{v.category}{v.year ? ` · ${v.year}` : ''}</p>
                    </div>
                    <p className="text-right flex-shrink-0">
                      <span className="block font-extrabold text-emerald-700">{formatRupiah(v.price)}</span>
                      <span className="text-[10px] text-slate-500">{v.priceUnit}</span>
                    </p>
                  </div>
                  <p className="text-xs text-slate-500">
                    Stok {stock} unit · {v.seats || '-'} kursi · {v.transmission || '-'} · {v.fuel || '-'}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {v.stocks.length
                      ? v.stocks.map((s) => `${s.locationId}: ${s.stock}`).join(' · ')
                      : 'Belum ada stok di hub mana pun'}
                  </p>
                  {canManage && (
                    <div className="flex gap-2 pt-1">
                      <button type="button" onClick={() => setEditing(v)} className={ghostBtnCls}>
                        <Pencil className="w-3.5 h-3.5" /> Ubah
                      </button>
                      {v.active ? (
                        <button type="button" disabled={busyId === v.id} onClick={() => remove(v)}
                          className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 text-red-700 text-xs font-bold px-3.5 py-2.5 rounded-xl disabled:opacity-50">
                          <Trash2 className="w-3.5 h-3.5" /> Hapus
                        </button>
                      ) : (
                        <button type="button" disabled={busyId === v.id} onClick={() => reactivate(v)}
                          className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold px-3.5 py-2.5 rounded-xl disabled:opacity-50">
                          <Undo2 className="w-3.5 h-3.5" /> Aktifkan
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        {vehicles.length === 0 && (
          <div className={`${cardCls} py-12 text-center text-sm text-slate-500`}>
            Tidak ada produk yang cocok dengan filter.
          </div>
        )}
      </div>
    </State>
  );
}
