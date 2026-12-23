
// Gaya bersama halaman admin — mengikuti UI kit Kelompok-3:
// latar #faf9fe, ungu (purple-600/700), gelap #0e0c1f, sudut membulat besar,
// font Plus Jakarta Sans (dari index.css).
export const inputCls =
  'w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-800 ' +
  'focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-300';
export const labelCls =
  'text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1';
export const cardCls =
  'bg-white border border-purple-100/80 rounded-3xl shadow-sm shadow-purple-950/5';
export const primaryBtnCls =
  'inline-flex items-center gap-1.5 bg-gradient-to-r from-[#6320ee] to-[#5113d9] hover:from-[#571ad6] ' +
  'hover:to-[#450ec2] text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-md shadow-purple-600/20 ' +
  'transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed';
export const ghostBtnCls =
  'inline-flex items-center gap-1.5 bg-white border border-slate-200 text-slate-700 text-xs font-bold ' +
  'px-3.5 py-2.5 rounded-xl hover:border-purple-300 hover:text-purple-700 transition disabled:opacity-50';

export const ROLE_META = {
  admin: { label: 'Admin', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  client: { label: 'Client/User', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};
export const roleMeta = (role) => ROLE_META[role] ?? { label: role, cls: ROLE_META.client.cls };

export const ACCOUNT_STATUS_META = {
  active: { label: 'Aktif', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  suspended: { label: 'Dinonaktifkan', cls: 'bg-red-50 text-red-700 border-red-200' },
};
export const accountStatusMeta = (status) =>
  ACCOUNT_STATUS_META[status] ?? ACCOUNT_STATUS_META.active;

export const PAYMENT_META = {
  unpaid: { label: 'Belum Dibayar', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  paid: { label: 'Lunas', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  refunded: { label: 'Dikembalikan', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};
export const paymentMeta = (status) => PAYMENT_META[status] ?? PAYMENT_META.unpaid;
// Paid lama (migrasi 1798) tanpa bukti: tampil beda, tidak dihitung pendapatan.
export const paymentLabel = (row) =>
  row.payment_status === 'paid' && row.payment_verified === false
    ? 'Lunas (belum terverifikasi)'
    : paymentMeta(row.payment_status).label;

export const initials = (name) =>
  (name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
