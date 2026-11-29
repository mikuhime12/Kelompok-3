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
