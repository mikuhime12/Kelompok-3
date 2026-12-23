export const STATUS_META = {
  pending_confirmation: { label: 'Menunggu Konfirmasi', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  confirmed: { label: 'Dikonfirmasi', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  ongoing: { label: 'Sedang Berjalan', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  completed: { label: 'Selesai', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  cancelled: { label: 'Dibatalkan', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  rejected: { label: 'Ditolak', cls: 'bg-red-50 text-red-700 border-red-200' },
  expired: { label: 'Kedaluwarsa', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
};

export const statusMeta = (status) =>
  STATUS_META[status] ?? { label: status, cls: 'bg-slate-100 text-slate-600 border-slate-200' };

export const CANCELLABLE = ['pending_confirmation', 'confirmed'];

// Harus sama dengan backend/lib/bookingStatus.js
export const ADMIN_TRANSITIONS = {
  pending_confirmation: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['ongoing', 'cancelled'],
  ongoing: ['completed'],
  completed: [],
  cancelled: [],
  rejected: [],
  expired: [],
};

// Transisi pembayaran yang sah dari keadaan sekarang (cermin
// backend/lib/paymentStatus.js; backend tetap penegak akhirnya).
export function paymentTransitions(booking) {
  const { status, payment_status: from, payment_verified: verified } = booking;
  if (from === 'unpaid') {
    return ['cancelled', 'rejected', 'expired'].includes(status) ? [] : ['paid'];
  }
  if (from === 'paid') {
    const out = [];
    if (!verified && !['cancelled', 'rejected', 'expired'].includes(status)) out.push('paid');
    if (['cancelled', 'rejected', 'expired', 'completed'].includes(status)) out.push('refunded');
    if (['pending_confirmation', 'confirmed'].includes(status)) out.push('unpaid');
    return out;
  }
  return [];
}
