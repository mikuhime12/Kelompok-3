/**
 * Keamanan auth (#46) + verifikasi email/reset password (#28).
 *
 * Nomor dipindah ke sesudah migrasi terakhir (1804000000000) dan
 * isinya dibuat idempotent (tahan jalan ulang / sebagian sudah ada):
 * database Supabase tim sudah mencatat migrasi lama
 * 1800000000000_admin-email-admin123 dan
 * 1800000000000_keamanan-auth-dan-token-booking pernah jalan,
 * sebagian kolom di bawah sudah dibuat migrasi lama itu, dan
 * catatan pgmigrations-nya sudah sampai 1803000000000.
 * node-pg-migrate hanya menjalankan migrasi bernomor sesudah
 * catatan terakhir, jadi nomor lama (1800000000000/1800000000001)
 * tidak akan pernah jalan di database itu dan checkOrder gagal.
 * Di database fresh urutannya: stub 1800000000000 (no-op), 1801,
 * 1802, 1803, lalu migrasi ini; perilaku akhirnya sama.
 *
 * - daftar_akun.email_verified_at : NULL = belum terverifikasi.
 *   Akun lama dianggap terverifikasi (grandfather).
 * - daftar_akun.must_change_password : dipertahankan sebagai kolom;
 *   penandaan wajib ganti password dibatalkan migrasi 1802
 *   (keputusan pemilik: kredensial admin bawaan tetap, ganti
 *   password hanya opsi sukarela).
 * - auth_tokens : token verifikasi email & reset password (hash).
 * - bookings.access_token (plaintext) diganti access_token_hash.
 * - bookings.idempotency_scope : Idempotency-Key unik per pemilik.
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.sql(`
    ALTER TABLE "daftar_akun"
      ADD COLUMN IF NOT EXISTS email_verified_at timestamptz,
      ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false`);
  pgm.sql(
    `UPDATE "daftar_akun" SET email_verified_at = COALESCE(created_at, now())
      WHERE email_verified_at IS NULL`
  );
  // Migrasi ini sekarang jalan SESUDAH 1802 yang membatalkan
  // penandaan wajib ganti password, jadi jangan tandai lagi:
  // netralkan agar keputusan pemilik (kredensial bawaan tetap,
  // ganti password sukarela) berlaku di database fresh maupun
  // Supabase yang 1802-nya sudah tercatat jalan.
  pgm.sql(
    `UPDATE "daftar_akun" SET must_change_password = false
      WHERE must_change_password = true`
  );

  pgm.sql(`
    CREATE TABLE IF NOT EXISTS "auth_tokens" (
      id bigserial PRIMARY KEY,
      account_id integer NOT NULL REFERENCES "daftar_akun" ON DELETE CASCADE,
      purpose varchar(30) NOT NULL,
      token_hash varchar(64) NOT NULL UNIQUE,
      expires_at timestamptz NOT NULL,
      used_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT current_timestamp
    )`);
  pgm.sql(`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'auth_tokens_purpose_check'
           AND conrelid = 'public.auth_tokens'::regclass
      ) THEN
        ALTER TABLE "auth_tokens" ADD CONSTRAINT auth_tokens_purpose_check
          CHECK (purpose IN ('email_verification', 'password_reset'));
      END IF;
    END $$;`);
  pgm.sql(
    `CREATE INDEX IF NOT EXISTS auth_tokens_account_id_purpose_idx
       ON "auth_tokens" (account_id, purpose)`
  );
  pgm.sql(`
    DO $$ BEGIN
      IF to_regclass('public.auth_tokens') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public."auth_tokens" ENABLE ROW LEVEL SECURITY';
      END IF;
    END $$;`);

  // Token booking: plaintext -> hash SHA-256 (hex), hanya bila kolom
  // lama masih ada; baris yang hash-nya kosong tanpa token lama diisi
  // hash acak agar NOT NULL/unik tetap bisa dipasang.
  pgm.sql(
    `ALTER TABLE "bookings"
       ADD COLUMN IF NOT EXISTS access_token_hash varchar(64)`
  );
  pgm.sql(`
    DO $$ BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'bookings'
           AND column_name = 'access_token'
      ) THEN
        UPDATE bookings
           SET access_token_hash = encode(sha256(access_token::bytea), 'hex')
         WHERE access_token_hash IS NULL AND access_token IS NOT NULL;
      END IF;
    END $$;`);
  pgm.sql(
    `UPDATE bookings
        SET access_token_hash = encode(sha256((id::text || random()::text)::bytea), 'hex')
      WHERE access_token_hash IS NULL`
  );
  pgm.sql(
    `ALTER TABLE "bookings" ALTER COLUMN access_token_hash SET NOT NULL`
  );
  pgm.sql(
    `CREATE UNIQUE INDEX IF NOT EXISTS bookings_access_token_hash_key
       ON "bookings" (access_token_hash)`
  );
  pgm.sql(`ALTER TABLE "bookings" DROP COLUMN IF EXISTS access_token`);

  // Idempotency-Key terikat pemilik (akun/IP), bukan global.
  pgm.sql(
    `ALTER TABLE "bookings"
       ADD COLUMN IF NOT EXISTS idempotency_scope varchar(255)`
  );
  pgm.sql(
    `UPDATE bookings SET idempotency_scope = 'legacy:' || id::text
      WHERE idempotency_key IS NOT NULL AND idempotency_scope IS NULL`
  );
  pgm.sql(
    `ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_idempotency_key_key`
  );
  pgm.sql(
    `CREATE UNIQUE INDEX IF NOT EXISTS bookings_idempotency_scope_key_idx
       ON bookings (idempotency_scope, idempotency_key)
      WHERE idempotency_key IS NOT NULL`
  );
};

/**
 * Rollback destruktif untuk token (hash tidak bisa dikembalikan).
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.sql(`DROP INDEX IF EXISTS bookings_idempotency_scope_key_idx`);
  pgm.sql(`ALTER TABLE "bookings" DROP COLUMN IF EXISTS idempotency_scope`);
  pgm.sql(`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'bookings_idempotency_key_key'
           AND conrelid = 'public.bookings'::regclass
      ) THEN
        ALTER TABLE bookings ADD CONSTRAINT bookings_idempotency_key_key
          UNIQUE (idempotency_key);
      END IF;
    END $$;`);

  pgm.sql(
    `ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS access_token varchar(64)`
  );
  pgm.sql(
    `UPDATE bookings
        SET access_token = encode(sha256((id::text || random()::text)::bytea), 'hex')
      WHERE access_token IS NULL`
  );
  pgm.sql(`ALTER TABLE "bookings" ALTER COLUMN access_token SET NOT NULL`);
  pgm.sql(
    `CREATE UNIQUE INDEX IF NOT EXISTS bookings_access_token_key
       ON "bookings" (access_token)`
  );
  pgm.sql(`DROP INDEX IF EXISTS bookings_access_token_hash_key`);
  pgm.sql(
    `ALTER TABLE "bookings" DROP CONSTRAINT IF EXISTS bookings_access_token_hash_key`
  );
  pgm.sql(`ALTER TABLE "bookings" DROP COLUMN IF EXISTS access_token_hash`);

  pgm.sql(`DROP TABLE IF EXISTS "auth_tokens"`);
  pgm.sql(
    `ALTER TABLE "daftar_akun"
       DROP COLUMN IF EXISTS email_verified_at,
       DROP COLUMN IF EXISTS must_change_password`
  );
};
