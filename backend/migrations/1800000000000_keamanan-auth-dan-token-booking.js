/**
 * Stub pencatat riwayat — TIDAK melakukan apa-apa.
 *
 * Database Supabase tim sudah mencatat migrasi bernama ini pernah
 * jalan di tabel pgmigrations. File aslinya sempat diganti nama
 * menjadi 1800000000001_keamanan-auth-dan-token-booking, sehingga
 * tanpa file ini node-pg-migrate gagal checkOrder:
 * "Not run migration 1800000000001_... is preceding already run
 * migration 1800000000000_keamanan-auth-dan-token-booking".
 *
 * Isi perubahan aslinya sudah tercakup migrasi berikutnya
 * 1800000000001_keamanan-auth-dan-token-booking yang idempotent
 * (tahan jalan di database yang sebagian kolomnya sudah ada),
 * jadi stub ini aman di database fresh maupun yang sudah jalan:
 * di database fresh stub ini no-op lalu 1800000000001 menjalankan
 * perubahan sebenarnya.
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

export const up = () => {};

export const down = () => {};
