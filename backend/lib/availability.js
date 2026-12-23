import { ApiError, notFound, validationError } from "./http.js";
import { activeBookingSql } from "./bookingStatus.js";
import { expireStalePending } from "./bookingExpiry.js";

/**
 * Cek ketersediaan satu kendaraan di satu hub pada rentang waktu.
 * Tersedia bila jumlah booking aktif yang tumpang tindih < stock hub tersebut.
 * Dengan { lock: true } baris vehicle_locations di-lock (FOR UPDATE) sehingga
 * dua transaksi yang memesan unit sama diserialkan -> tidak ada double booking.
 * Lock dan penghitungan sengaja dua query terpisah: pada READ COMMITTED, query
 * kedua memakai snapshot baru sehingga booking yang di-commit selama menunggu lock
 * ikut terhitung. `db` boleh pool atau client transaksi.
 */
export async function checkAvailability(
  db,
  vehicleDbId,
  locationId,
  pickupAt,
  returnAt,
  { lock = false } = {}
) {
  // Lazy expiry sebelum menghitung stok: pending kedaluwarsa melepas unit.
  // Dilakukan sebelum lock vehicle_locations agar urutan lock konsisten.
  await expireStalePending(db);
  const { rows } = await db.query(
    `SELECT stock FROM vehicle_locations
      WHERE vehicle_id = $1 AND location_id = $2
      ${lock ? "FOR UPDATE" : ""}`,
    [vehicleDbId, locationId]
  );
  if (rows.length === 0) return false; // kendaraan tidak ada di hub ini

  const booked = await db.query(
    `SELECT COUNT(*)::int AS booked
       FROM bookings
      WHERE vehicle_id = $1 AND location_id = $2
        AND ${activeBookingSql('bookings')}
        AND pickup_at < $4
        AND return_at > $3`,
    [vehicleDbId, locationId, pickupAt.toISOString(), returnAt.toISOString()]
  );
  return rows[0].stock > booked.rows[0].booked;
}

export async function findActiveVehicle(db, slug) {
  const { rows } = await db.query(
    "SELECT * FROM vehicles WHERE slug = $1 AND active = TRUE",
    [slug]
  );
  if (rows.length === 0) throw notFound("VEHICLE_NOT_FOUND", "Kendaraan tidak ditemukan.");
  return rows[0];
}

export async function findActiveLocation(db, id) {
  const { rows } = await db.query(
    "SELECT * FROM locations WHERE id = $1 AND active = TRUE",
    [id]
  );
  if (rows.length === 0) throw notFound("LOCATION_NOT_FOUND", "Kota tidak ditemukan.");
  return rows[0];
}

export function assertRentalSupported(vehicle, rentalType) {
  const ok = rentalType === "driver" ? vehicle.supports_driver : vehicle.supports_self;
  if (!ok) {
    throw validationError([
      {
        field: "rentalType",
        message:
          rentalType === "driver"
            ? "Kendaraan ini tidak tersedia dengan supir."
            : "Kendaraan ini tidak tersedia tanpa supir.",
      },
    ]);
  }
}

export const unavailable = () =>
  new ApiError(
    409,
    "VEHICLE_UNAVAILABLE",
    "Kendaraan tidak tersedia pada rentang waktu yang dipilih."
  );
