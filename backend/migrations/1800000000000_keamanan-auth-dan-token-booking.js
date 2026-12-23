/**
 * Keamanan auth (#46) + verifikasi email/reset password (#28):
 *
 * - daftar_akun.email_verified_at : NULL = belum terverifikasi (pendaftar
 *   baru). Semua akun yang sudah ada sebelum migrasi ini dianggap
 *   terverifikasi (grandfather) agar tidak ada yang terkunci, termasuk
 *   akun admin bawaan.
 * - daftar_akun.must_change_password : true untuk akun admin bawaan yang
 *   password-nya masih password bawaan migrasi 1799, supaya UI/backend
 *   production memaksa ganti password. Login lokal admin/admin tetap bisa.
 * - auth_tokens : token verifikasi email & reset password, disimpan
 *   sebagai hash SHA-256, sekali pakai, ada kedaluwarsa.
 * - bookings.access_token (plaintext) diganti access_token_hash
 *   (SHA-256). Kode akses lama tetap berlaku karena hash dihitung dari
 *   token lama; token asli tidak lagi tersimpan.
 * - bookings.idempotency_scope : Idempotency-Key kini unik per pemilik
 *   (akun login atau IP tamu), bukan global. Baris lama diberi scope
 *   "legacy:<id>" agar tidak bertabrakan.
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

// Hash bcrypt password bawaan "admin" dari migrasi 1799.
const DEFAULT_ADMIN_PASSWORD_HASH =
  "$2b$10$FgQoqlPNbOJs..SqwDUaluW9wtgN.UruXudjaJXOu09PJmtBk95Hq";

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.addColumns("daftar_akun", {
    email_verified_at: { type: "timestamptz" },
    must_change_password: { type: "boolean", notNull: true, default: false },
  });
  // Grandfather: akun lama (termasuk admin bawaan) tidak terkunci.
  pgm.sql(
    `UPDATE "daftar_akun" SET email_verified_at = COALESCE(created_at, now())
      WHERE email_verified_at IS NULL`
  );
  // Admin bawaan yang masih memakai password bawaan wajib ganti password.
  pgm.sql(
    `UPDATE "daftar_akun" SET must_change_password = true
      WHERE LOWER(email) = 'admin' AND password_hash = '${DEFAULT_ADMIN_PASSWORD_HASH}'`
  );

  pgm.createTable("auth_tokens", {
    id: { type: "bigserial", primaryKey: true },
    account_id: {
      type: "integer",
      notNull: true,
      references: "daftar_akun",
      onDelete: "CASCADE",
    },
    purpose: { type: "varchar(30)", notNull: true },
    token_hash: { type: "varchar(64)", notNull: true, unique: true },
    expires_at: { type: "timestamptz", notNull: true },
    used_at: { type: "timestamptz" },
    created_at: {
      type: "timestamptz",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
  });
  pgm.addConstraint("auth_tokens", "auth_tokens_purpose_check", {
    check: "purpose IN ('email_verification', 'password_reset')",
  });
  pgm.createIndex("auth_tokens", ["account_id", "purpose"]);
  pgm.sql(`
    DO $$ BEGIN
      IF to_regclass('public.auth_tokens') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public."auth_tokens" ENABLE ROW LEVEL SECURITY';
      END IF;
    END $$;`);

  // Token booking: plaintext -> hash SHA-256 (hex).
  pgm.addColumn("bookings", {
    access_token_hash: { type: "varchar(64)" },
  });
  pgm.sql(
    `UPDATE bookings
        SET access_token_hash = encode(sha256(access_token::bytea), 'hex')`
  );
  pgm.alterColumn("bookings", "access_token_hash", { notNull: true });
  pgm.addConstraint("bookings", "bookings_access_token_hash_key", {
    unique: "access_token_hash",
  });
  pgm.dropColumn("bookings", "access_token");

  // Idempotency-Key terikat pemilik (akun/IP), bukan global.
  pgm.addColumn("bookings", {
    idempotency_scope: { type: "varchar(255)" },
  });
  pgm.sql(
    `UPDATE bookings SET idempotency_scope = 'legacy:' || id::text
      WHERE idempotency_key IS NOT NULL`
  );
  pgm.sql(
    `ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_idempotency_key_key`
  );
  pgm.sql(
    `CREATE UNIQUE INDEX bookings_idempotency_scope_key_idx
       ON bookings (idempotency_scope, idempotency_key)
      WHERE idempotency_key IS NOT NULL`
  );
};

/**
 * Rollback bersifat destruktif untuk token: hash tidak bisa dikembalikan
 * menjadi token asli, jadi access_token diisi nilai acak baru (kode akses
 * lama berhenti berlaku) dan token verifikasi/reset dihapus.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.sql(`DROP INDEX IF EXISTS bookings_idempotency_scope_key_idx`);
  pgm.dropColumn("bookings", "idempotency_scope");
  pgm.sql(
    `ALTER TABLE bookings ADD CONSTRAINT bookings_idempotency_key_key UNIQUE (idempotency_key)`
  );

  pgm.addColumn("bookings", {
    access_token: { type: "varchar(64)" },
  });
  pgm.sql(
    `UPDATE bookings SET access_token = encode(sha256((id::text || random()::text)::bytea), 'hex')`
  );
  pgm.alterColumn("bookings", "access_token", { notNull: true });
  pgm.addConstraint("bookings", "bookings_access_token_key", {
    unique: "access_token",
  });
  pgm.dropConstraint("bookings", "bookings_access_token_hash_key");
  pgm.dropColumn("bookings", "access_token_hash");

  pgm.dropTable("auth_tokens");
  pgm.dropColumns("daftar_akun", ["email_verified_at", "must_change_password"]);
};
