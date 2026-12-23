import { useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiJson } from '../../lib/api';
import { inputCls, labelCls } from './shared';
import { httpsUrlProblem } from '../../lib/validation';

const EMPTY_VEHICLE = {
  id: '', name: '', category: 'Mobil', type: 'car', year: '', badge: '', badgeColor: 'blue',
  description: '', image: '', seats: '', transmission: '', fuel: 'Bensin', price: 300000,
  priceUnit: '/ hari', supportsSelf: true, supportsDriver: true, active: true, stocks: [],
};

export default function VehicleForm({ initial, locations, onSaved, onCancel }) {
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
    const photoProblem = httpsUrlProblem(form.image, 'URL foto utama')
      || httpsUrlProblem(form.fallbackImage, 'URL foto cadangan');
    if (photoProblem) {
      setError(new Error(photoProblem));
      return;
    }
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
      <label htmlFor={`${uid}-${key}`} className={labelCls}>{label}</label>
      <input id={`${uid}-${key}`} value={form[key] ?? ''} onChange={set(key)} className={inputCls} aria-invalid={Boolean(fieldErr(key))} {...props} />
      {fieldErr(key) && <p role="alert" className="text-[11px] text-red-600 mt-0.5">{fieldErr(key)}</p>}
    </div>
  );

  return (
    <form onSubmit={submit} className="rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4 space-y-3">
      <h3 className="text-sm font-extrabold text-slate-900">{isNew ? 'Tambah kendaraan' : `Ubah ${initial.name}`}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {field('id', 'ID (slug)', { required: true, disabled: !isNew, placeholder: 'toyota-innova' })}
        {field('name', 'Nama', { required: true, maxLength: 120 })}
        <div>
          <label htmlFor={`${uid}-type`} className={labelCls}>Jenis</label>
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
        <label htmlFor={`${uid}-file`} className={labelCls}>Unggah foto (JPG/PNG/WebP, maks 2 MB)</label>
        <input id={`${uid}-file`} type="file" accept="image/jpeg,image/png,image/webp" onChange={onFile} disabled={uploading} className="text-xs" />
        {uploading && <p role="status" className="text-[11px] text-slate-500 mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Mengunggah…</p>}
        {uploadError && <p role="alert" className="text-[11px] text-red-600 mt-1">{uploadError}</p>}
      </div>
      {field('image', 'atau URL foto utama (https://…)', { type: 'url', pattern: 'https://.*', title: 'URL foto wajib diawali https://' })}
      {field('fallbackImage', 'URL foto cadangan (opsional, https://…)', { type: 'url', pattern: 'https://.*', title: 'URL foto wajib diawali https://' })}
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

