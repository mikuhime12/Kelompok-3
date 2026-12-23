// Alur status booking yang diizinkan untuk admin.
// 'expired' hanya ditetapkan sistem (expiry pending, lib/bookingExpiry.js),
// bukan target transisi manual admin.
export const BOOKING_TRANSITIONS = {
  pending_confirmation: ["confirmed", "rejected", "cancelled"],
  confirmed: ["ongoing", "cancelled"],
  ongoing: ["completed"],
  completed: [],
  cancelled: [],
  rejected: [],
  expired: [],
};

// Status yang membebaskan unit (lock dilepas).
export const RELEASING_STATUSES = ["cancelled", "rejected", "completed", "expired"];

export const canTransition = (from, to) =>
  (BOOKING_TRANSITIONS[from] ?? []).includes(to);

// Status yang masih menahan unit kendaraan pada rentang waktunya (dipakai pengecekan stok).
export const ACTIVE_STATUSES = ["pending_confirmation", "confirmed", "ongoing"];

// Potongan SQL siap pakai untuk ACTIVE_STATUSES (konstanta internal, bukan input pengguna).
export const ACTIVE_STATUSES_SQL = ACTIVE_STATUSES.map((s) => `'${s}'`).join(", ");

// Kondisi SQL "booking ini benar-benar menahan stok" untuk alias `alias`:
// status aktif DAN bukan pending belum dibayar yang sudah melewati batas
// expiry (lazy expiry mengubah statusnya; kondisi ini pengaman kedua agar
// stok tidak terkunci walau penyapuan belum berjalan).
export const activeBookingSql = (alias = "b") =>
  `${alias}.status IN (${ACTIVE_STATUSES_SQL})
   AND NOT (${alias}.status = 'pending_confirmation'
            AND ${alias}.payment_status = 'unpaid'
            AND ${alias}.pending_expires_at IS NOT NULL
            AND ${alias}.pending_expires_at <= now())`;
