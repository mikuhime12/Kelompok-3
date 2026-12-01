/** @type {import('node-pg-migrate').ColumnDefinitions | undefined} */
export const shorthands = undefined;

// Supabase membuka semua tabel schema "public" lewat REST API (anon key).
// Backend ini terhubung langsung sebagai role "postgres" (melewati RLS), jadi
// RLS diaktifkan TANPA policy = tabel tidak bisa diakses lewat API publik Supabase.
// Aman dijalankan di PostgreSQL biasa (RLS hanya mengunci akses untuk role non-owner).
const TABLES = [
  "daftar_akun",
  "user_sessions",
  "vehicles",
  "locations",
  "vehicle_locations",
  "bookings",
  "vehicle_availability_locks",
  "pgmigrations",
];

export const up = (pgm) => {
  for (const table of TABLES) {
    pgm.sql(`
      DO $$ BEGIN
        IF to_regclass('public.${table}') IS NOT NULL THEN
          EXECUTE 'ALTER TABLE public."${table}" ENABLE ROW LEVEL SECURITY';
        END IF;
      END $$;`);
  }
};

export const down = (pgm) => {
  for (const table of TABLES) {
    pgm.sql(`
      DO $$ BEGIN
        IF to_regclass('public.${table}') IS NOT NULL THEN
          EXECUTE 'ALTER TABLE public."${table}" DISABLE ROW LEVEL SECURITY';
        END IF;
      END $$;`);
  }
};
