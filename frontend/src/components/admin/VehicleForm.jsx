import { useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiJson } from '../../lib/api';
import { inputCls, labelCls } from './shared';
import { httpsUrlProblem } from '../../lib/validation';

// Form kendaraan admin sengaja ringkas: hanya nama, jenis, tahun, harga per
// hari, kursi, URL foto utama, deskripsi, stok per kota, serta opsi lepas kunci,
// dengan supir, dan status aktif yang ditampilkan.
// Field lain (slug, kategori, transmisi, bahan bakar, badge, foto
// cadangan) tidak ditampilkan:
// - saat tambah, slug dibuat otomatis dari nama dan field lain memakai
//   nilai default di bawah;
// - saat ubah, field tersembunyi tidak dikirim sama sekali, sehingga nilai
//   lama di database tidak tertimpa.
const EMPTY_VEHICLE = {
  name: '', type: 'car', year: '', price: 300000, seats: '5 Kursi', image: '', description: '', stocks: [],
  supportsSelf: true, supportsDriver: true, active: true,
};

const CATEGORY_OF_TYPE = { car: 'Mobil', luxury: 'Mobil', motor: 'Sewa Motor' };

const slugOf = (name) => name
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 60)
  .replace(/-+$/, '');

export default function VehicleForm({ initial, locations, onSaved, onCancel }) {
  const uid = useId();
  const isNew = !initial;
  const [form, setForm] = useState(() => (initial
    ? {
      name: initial.name ?? '',
      type: initial.type ?? 'car',
      year: initial.year ?? '',
      price: initial.price ?? '',
      seats: initial.seats ?? '',
      image: initial.image ?? '',
      description: initial.description ?? '',
      stocks: initial.stocks ?? [],
      supportsSelf: initial.supportsSelf ?? true,
      supportsDriver: initial.supportsDriver ?? true,
      active: initial.active ?? true,
    }
    : EMPTY_VEHICLE));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const stockOf = (locationId) => form.stocks.find((s) => s.locationId === locationId)?.stock ?? 0;
  const setStock = (locationId, value) => setForm((f) => ({
    ...f,
    stocks: [...f.stocks.filter((s) => s.locationId !== locationId), { locationId, stock: Math.max(0, Number(value) || 0) }],
  }));
  const fieldErr = (name) => error?.details?.find((d) => d.field === name)?.message;

  const submit = async (e) => {
    e.preventDefault();
    const photoProblem = httpsUrlProblem(form.image, 'URL foto utama');
    if (photoProblem) {
      setError(new Error(photoProblem));
      return;
    }
    setBusy(true);
    setError(null);
    const visible = {
      name: form.name.trim(),
      type: form.type,
      year: form.year,
      price: Number(form.price),
      seats: form.seats.trim(),
      image: form.image,
      description: form.description,
      stocks: form.stocks.filter((s) => s.stock > 0),
      supportsSelf: form.supportsSelf,
      supportsDriver: form.supportsDriver,
      active: form.active,
    };
    try {
      if (isNew) {
        await apiJson('/api/admin/vehicles', {
          method: 'POST',
          json: {
            ...visible,
            id: slugOf(visible.name),
            category: CATEGORY_OF_TYPE[form.type] ?? 'Mobil',
            badge: '',
            badgeColor: 'blue',
            transmission: '',
            fuel: 'Bensin',
            priceUnit: '/ hari',
          },
        });
      } else {
        // Kategori hanya diselaraskan bila jenisnya berubah, supaya kategori
        // lama (mis. Mobil Listrik (EV)) tidak tertimpa saat edit biasa.
        const patch = form.type !== initial.type
          ? { ...visible, category: CATEGORY_OF_TYPE[form.type] ?? 'Mobil' }
          : visible;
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
      <label htmlFor={`${uid}-${key}`} className={labelCls}>{label}</label>
      <input id={`${uid}-${key}`} value={form[key] ?? ''} onChange={set(key)} className={inputCls} aria-invalid={Boolean(fieldErr(key))} {...props} />
      {fieldErr(key) && <p role="alert" className="text-[11px] text-red-600 mt-0.5">{fieldErr(key)}</p>}
    </div>
  );

  return (
    <form onSubmit={submit} className="rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4 space-y-3">
      <h3 className="text-sm font-extrabold text-slate-900">{isNew ? 'Tambah kendaraan' : `Ubah ${initial.name}`}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {field('name', 'Nama kendaraan', { required: true, maxLength: 120, placeholder: 'Toyota Innova' })}
        <div>
          <label htmlFor={`${uid}-type`} className={labelCls}>Jenis</label>
          <select id={`${uid}-type`} value={form.type} onChange={set('type')} className={inputCls}>
            <option value="car">Mobil</option><option value="luxury">Mobil mewah</option><option value="motor">Motor</option>
          </select>
        </div>
        {field('year', 'Tahun', { type: 'number', min: 1990, max: 2100, placeholder: '2024' })}
        {field('price', 'Harga per hari (Rp)', { type: 'number', min: 1000, step: 1000, required: true })}
        {field('seats', 'Kursi', { maxLength: 20, placeholder: '5 Kursi' })}
      </div>
      {field('image', 'URL foto utama (https://…)', { type: 'url', pattern: 'https://.*', title: 'URL foto wajib diawali https://' })}
      {form.image && <img src={form.image} alt="Pratinjau foto kendaraan" className="h-24 rounded-xl object-cover border border-slate-200" />}
      {field('description', 'Deskripsi')}
      <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={form.supportsSelf} onChange={set('supportsSelf')} /> Lepas kunci</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={form.supportsDriver} onChange={set('supportsDriver')} /> Dengan supir</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={form.active} onChange={set('active')} /> Aktif</label>
      </div>
      <fieldset>
        <legend className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Stok unit per kota (0 = tidak tersedia)</legend>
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
        <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 bg-[#12211d] text-white text-xs font-bold px-4 py-2 rounded-xl disabled:opacity-60">
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Simpan
        </button>
        <button type="button" onClick={onCancel} className="text-xs font-bold text-slate-600 px-3 py-2">Batal</button>
      </div>
    </form>
  );
}
