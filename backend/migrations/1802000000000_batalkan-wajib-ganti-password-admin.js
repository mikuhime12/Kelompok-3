/**
 * Batalkan pemaksaan ganti password akun admin bawaan.
 *
 * Keputusan pemilik (23 Desember 2026): akun bawaan admin/admin dari
 * migrasi 1799 tetap dipakai apa adanya, di lokal maupun production.
 * Migrasi 1800 sempat menandai akun itu must_change_password=true dan
 * backend production menolak API lain (403 PASSWORD_CHANGE_REQUIRED)
 * sampai password diganti; penandaan dan pemblokiran itu dibatalkan.
 *
 * - up   : menetralkan semua must_change_password=true menjadi false.
 *          Kolomnya sengaja DIPERTAHANKAN (tidak di-drop) agar aman
 *          untuk DB yang sudah menjalankan migrasi 1800/db42cb3 maupun
 *          yang belum, dan agar kode lama yang masih membaca kolom
 *          ini tidak error selama masa transisi deploy. Kode aplikasi
 *          sekarang tidak lagi membaca/menulis kolom ini; ganti
 *          password tetap tersedia sebagai opsi sukarela di aplikasi.
 *          Password, status akun, dan verifikasi email tidak diubah.
 * - down : mengembalikan penandaan lama hanya untuk akun bawaan yang
 *          masih memakai password bawaan migrasi 1799 (perilaku
 *          migrasi 1800), untuk rollback yang setia. Akun lain tidak
 *          disentuh.
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

// Hash bcrypt password bawaan "admin" dari migrasi 1799 (hanya untuk
// rollback/down di bawah).
const DEFAULT_ADMIN_PASSWORD_HASH =
  "$2b$10$FgQoqlPNbOJs..SqwDUaluW9wtgN.UruXudjaJXOu09PJmtBk95Hq";

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  // Toleran urutan baru: migrasi keamanan yang membuat kolom ini
  // sekarang bernomor 1804000000000 (jalan sesudah migrasi ini),
  // jadi di database fresh kolomnya mungkin belum ada.
  pgm.sql(
    `ALTER TABLE "daftar_akun"
       ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false`
  );
  pgm.sql(
    `UPDATE "daftar_akun" SET must_change_password = false
      WHERE must_change_password = true`
  );
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.sql(
    `ALTER TABLE "daftar_akun"
       ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false`
  );
  pgm.sql(
    `UPDATE "daftar_akun" SET must_change_password = true
      WHERE LOWER(email) = 'admin'
        AND password_hash = '${DEFAULT_ADMIN_PASSWORD_HASH}'`
  );
};
