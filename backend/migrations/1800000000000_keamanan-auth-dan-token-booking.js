/**
 * Stub pencatat riwayat — TIDAK melakukan apa-apa.
 *
 * Database Supabase tim sudah mencatat migrasi bernama ini pernah
 * jalan di tabel pgmigrations, dan catatannya sudah sampai
 * 1803000000000. Isi aslinya dipindah ke nomor sesudah migrasi
 * terakhir, 1804000000000_keamanan-auth-dan-token-booking, karena
 * node-pg-migrate hanya menjalankan migrasi bernomor sesudah
 * catatan terakhir; tanpa file stub ini checkOrder gagal.
 *
 * Isi perubahan aslinya sudah tercakup migrasi berikutnya
 * 1804000000000_keamanan-auth-dan-token-booking yang idempotent
 * (tahan jalan di database yang sebagian kolomnya sudah ada),
 * jadi stub ini aman di database fresh maupun yang sudah jalan:
 * di database fresh stub ini no-op lalu 1804000000000 menjalankan
 * perubahan sebenarnya.
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

export const up = () => {};

export const down = () => {};
