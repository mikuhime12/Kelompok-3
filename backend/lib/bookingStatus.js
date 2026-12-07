// Alur status booking yang diizinkan untuk admin.
export const BOOKING_TRANSITIONS = {
  pending_confirmation: ["confirmed", "rejected", "cancelled"],
  confirmed: ["ongoing", "cancelled"],
  ongoing: ["completed"],
  completed: [],
  cancelled: [],
  rejected: [],
};

// Status yang membebaskan unit (lock dilepas).
export const RELEASING_STATUSES = ["cancelled", "rejected", "completed"];

export const canTransition = (from, to) =>
  (BOOKING_TRANSITIONS[from] ?? []).includes(to);

// Status yang masih menahan unit kendaraan pada rentang waktunya (dipakai pengecekan stok).
export const ACTIVE_STATUSES = ["pending_confirmation", "confirmed", "ongoing"];

// Potongan SQL siap pakai untuk ACTIVE_STATUSES (konstanta internal, bukan input pengguna).
export const ACTIVE_STATUSES_SQL = ACTIVE_STATUSES.map((s) => `'${s}'`).join(", ");
