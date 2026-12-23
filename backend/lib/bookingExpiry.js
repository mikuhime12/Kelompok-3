// Expiry booking pending + batas booking pending per akun/IP (#47).
//
// Booking `pending_confirmation` yang belum dibayar hanya menahan stok
// selama BOOKING_PENDING_TTL_MINUTES (default 120 menit = 2 jam) sejak
// dibuat. Lewat batas itu booking menjadi `expired` dan stok terlepas:
// - lazy expiry: expireStalePending() dipanggil sebelum baca/cek stok,
// - job interval di server.js menyapu berkala tanpa layanan eksternal.
// Booking pending yang sudah lunas TIDAK kedaluwarsa (menunggu konfirmasi
// admin dengan uang sudah masuk); pending_expires_at dikosongkan saat lunas
// atau dikonfirmasi.
//
// Batas pending aktif: per akun login dan per IP (hash, bukan IP mentah),
// supaya satu pihak tidak menghabiskan stok hub tanpa membayar.

import { createHash } from "node:crypto";

const envInt = (name, fallback, min, max) => {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
};

/** Umur booking pending belum dibayar, menit (default 120, rentang 5-1440). */
export const pendingTtlMinutes = () =>
  envInt("BOOKING_PENDING_TTL_MINUTES", 120, 5, 1440);

/** Maks booking pending aktif per akun login (default 3). */
export const maxPendingPerAccount = () =>
  envInt("BOOKING_MAX_PENDING_PER_ACCOUNT", 3, 1, 100);

/** Maks booking pending aktif per IP (default 5; longgar untuk NAT bersama). */
export const maxPendingPerIp = () =>
  envInt("BOOKING_MAX_PENDING_PER_IP", 5, 1, 100);

/** Waktu kedaluwarsa pending dari sekarang. */
export const pendingExpiresAt = (from = new Date()) =>
  new Date(from.getTime() + pendingTtlMinutes() * 60_000);

/** Hash IP pembuat booking (privasi: IP mentah tidak disimpan). */
export const hashIp = (ip) =>
  ip ? createHash("sha256").update(String(ip)).digest("hex") : null;

/**
 * Ubah booking pending belum dibayar yang melewati batas menjadi `expired`.
 * `db` boleh pool atau client transaksi. Mengembalikan jumlah yang diubah.
 * Aman dipanggil bersamaan: UPDATE ... WHERE status masih pending.
 */
export async function expireStalePending(db, { bookingId = null } = {}) {
  const { rowCount } = await db.query(
    `UPDATE bookings
        SET status = 'expired',
            cancel_reason = COALESCE(cancel_reason,
              'Kedaluwarsa otomatis: belum dibayar/dikonfirmasi dalam batas waktu.'),
            updated_at = now()
      WHERE status = 'pending_confirmation'
        AND payment_status = 'unpaid'
        AND pending_expires_at IS NOT NULL
        AND pending_expires_at <= now()
        ${bookingId ? "AND id = $1" : ""}`,
    bookingId ? [bookingId] : []
  );
  return rowCount;
}

/**
 * Hitung booking pending aktif (belum kedaluwarsa) milik akun dan/atau IP.
 * Dipanggil di dalam transaksi pembuatan booking setelah advisory lock
 * per pemilik, agar dua request bersamaan tidak sama-sama lolos batas.
 */
export async function countActivePending(db, { accountId = null, ipHash = null }) {
  const { rows } = await db.query(
    `SELECT
       COUNT(*) FILTER (WHERE $1::int IS NOT NULL AND account_id = $1)::int AS by_account,
       COUNT(*) FILTER (WHERE $2::text IS NOT NULL AND created_ip_hash = $2)::int AS by_ip
     FROM bookings
     WHERE status = 'pending_confirmation'
       AND (pending_expires_at IS NULL OR pending_expires_at > now()
            OR payment_status = 'paid')`,
    [accountId, ipHash]
  );
  return { byAccount: rows[0].by_account, byIp: rows[0].by_ip };
}
