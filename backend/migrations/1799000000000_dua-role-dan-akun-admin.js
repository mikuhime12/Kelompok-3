/**
 * Role disederhanakan menjadi dua: admin (akses penuh) dan client (pengguna).
 * - Akun lama ber-role "perental" diubah menjadi "client".
 * - Constraint role diperketat menjadi ('admin', 'client').
 * - Akun admin bawaan dibuat: email "admin", password "admin"
 *   (login dengannya langsung masuk dashboard admin).
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

// Hash bcrypt dari password "admin".
const ADMIN_PASSWORD_HASH =
  "$2b$10$FgQoqlPNbOJs..SqwDUaluW9wtgN.UruXudjaJXOu09PJmtBk95Hq";

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.sql("UPDATE \"daftar_akun\" SET role = 'client' WHERE role = 'perental'");
  pgm.sql("DELETE FROM role_permissions WHERE role = 'perental'");

  pgm.dropConstraint("daftar_akun", "daftar_akun_role_check");
  pgm.addConstraint("daftar_akun", "daftar_akun_role_check", {
    check: "role IN ('admin', 'client')",
  });
  pgm.dropConstraint("role_permissions", "role_permissions_role_check");
  pgm.addConstraint("role_permissions", "role_permissions_role_check", {
    check: "role IN ('admin', 'client')",
  });

  // Akun admin bawaan. Bila email "admin" sudah ada, jadikan admin dan
  // reset password-nya ke "admin" agar login bawaan selalu bisa dipakai.
  pgm.sql(`
    INSERT INTO "daftar_akun" (nama, email, password_hash, role, account_status)
    VALUES ('Admin', 'admin', '${ADMIN_PASSWORD_HASH}', 'admin', 'active')
    ON CONFLICT (LOWER(email)) DO UPDATE
      SET role = 'admin',
          account_status = 'active',
          password_hash = EXCLUDED.password_hash,
          updated_at = now()`);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.sql("DELETE FROM \"daftar_akun\" WHERE LOWER(email) = 'admin'");
  pgm.dropConstraint("role_permissions", "role_permissions_role_check");
  pgm.addConstraint("role_permissions", "role_permissions_role_check", {
    check: "role IN ('admin', 'perental', 'client')",
  });
  pgm.dropConstraint("daftar_akun", "daftar_akun_role_check");
  pgm.addConstraint("daftar_akun", "daftar_akun_role_check", {
    check: "role IN ('admin', 'perental', 'client')",
  });
};
