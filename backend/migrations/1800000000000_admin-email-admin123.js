/**
 * Stub pencatat riwayat — TIDAK melakukan apa-apa.
 *
 * Database Supabase tim sudah mencatat migrasi bernama ini pernah
 * jalan, tetapi file aslinya tidak ada di repo. Tanpa file ini,
 * node-pg-migrate selalu gagal checkOrder pada setiap migrate-up.
 * Isi perubahan aslinya sudah tercakup migrasi berikutnya
 * 1804000000000_keamanan-auth-dan-token-booking (idempotent),
 * jadi stub ini aman di database fresh maupun yang sudah jalan.
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

export const up = () => {};

export const down = () => {};
