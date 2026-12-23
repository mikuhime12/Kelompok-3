// Provisioning akun admin oleh operator (pengganti aman akun bawaan
// admin/admin). Dipakai backend/scripts/provision-admin.js:
//
//   ADMIN_EMAIL=admin@contoh.id ADMIN_PASSWORD='...' npm run provision-admin
//
// - Membuat akun admin baru atau memperbarui akun yang sudah ada
//   (hash password diganti, role=admin, status active, email dianggap
//   terverifikasi, kewajiban ganti password dicabut).
// - Bila email yang diprovision BUKAN "admin", akun bawaan "admin" yang
//   masih memakai password bawaan dinonaktifkan (suspended) agar jalur
//   produksi tidak menyisakan kredensial bawaan yang aktif. Untuk lokal,
//   login admin/admin tetap bisa selama provisioning belum dijalankan.
// - ADMIN_EMAIL boleh "admin" (mengamankan akun bawaan di tempat) atau
//   alamat email valid. Password minimal 12 karakter dan bukan password
//   bawaan/umum.
import bcrypt from "bcrypt";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WEAK = new Set([
  "admin", "admin123", "password", "password123", "123456789012",
  "rentgo123456", "changeme1234",
]);
// Hash bcrypt password bawaan "admin" dari migrasi 1799.
export const DEFAULT_ADMIN_PASSWORD_HASH =
  "$2b$10$FgQoqlPNbOJs..SqwDUaluW9wtgN.UruXudjaJXOu09PJmtBk95Hq";

export function validateProvisionInput({ email, password, nama }) {
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!cleanEmail || (cleanEmail !== "admin" && !EMAIL_RE.test(cleanEmail))) {
    throw new Error(
      'ADMIN_EMAIL wajib berupa alamat email valid (atau "admin" untuk mengamankan akun bawaan).'
    );
  }
  if (cleanEmail.length > 100) throw new Error("ADMIN_EMAIL maksimal 100 karakter.");
  if (typeof password !== "string" || password.length < 12) {
    throw new Error("ADMIN_PASSWORD minimal 12 karakter.");
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("ADMIN_PASSWORD terlalu panjang (maksimal 72 byte).");
  }
  if (WEAK.has(password.toLowerCase())) {
    throw new Error("ADMIN_PASSWORD terlalu umum; pakai password unik yang kuat.");
  }
  const cleanName = typeof nama === "string" && nama.trim() ? nama.trim() : "Admin";
  if (cleanName.length > 100) throw new Error("ADMIN_NAME maksimal 100 karakter.");
  return { email: cleanEmail, password, nama: cleanName };
}

/**
 * @param pool pg Pool
 * @returns {Promise<{account: object, created: boolean, suspendedDefaultAdmin: boolean}>}
 */
export async function provisionAdmin(pool, input) {
  const { email, password, nama } = validateProvisionInput(input);
  const passwordHash = await bcrypt.hash(password, 10);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      `SELECT id FROM "daftar_akun" WHERE LOWER(email) = $1 FOR UPDATE`,
      [email]
    );
    let account;
    let created = false;
    if (existing.rows[0]) {
      const updated = await client.query(
        `UPDATE "daftar_akun"
            SET nama = $2, password_hash = $3, role = 'admin',
                account_status = 'active',
                email_verified_at = COALESCE(email_verified_at, now()),
                must_change_password = false, updated_at = now()
          WHERE id = $1
          RETURNING id, nama, email, role, account_status`,
        [existing.rows[0].id, nama, passwordHash]
      );
      account = updated.rows[0];
    } else {
      const inserted = await client.query(
        `INSERT INTO "daftar_akun"
           (nama, email, password_hash, role, account_status, email_verified_at, must_change_password)
         VALUES ($1, $2, $3, 'admin', 'active', now(), false)
         RETURNING id, nama, email, role, account_status`,
        [nama, email, passwordHash]
      );
      account = inserted.rows[0];
      created = true;
    }

    let suspendedDefaultAdmin = false;
    if (email !== "admin") {
      const suspended = await client.query(
        `UPDATE "daftar_akun"
            SET account_status = 'suspended', updated_at = now()
          WHERE LOWER(email) = 'admin'
            AND password_hash = $1
            AND account_status <> 'suspended'
          RETURNING id`,
        [DEFAULT_ADMIN_PASSWORD_HASH]
      );
      suspendedDefaultAdmin = suspended.rowCount > 0;
      if (suspendedDefaultAdmin) {
        await client.query(
          `DELETE FROM user_sessions WHERE sess->>'userId' = $1`,
          [String(suspended.rows[0].id)]
        ).catch(() => {});
      }
    }

    await client.query("COMMIT");
    return { account, created, suspendedDefaultAdmin };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
