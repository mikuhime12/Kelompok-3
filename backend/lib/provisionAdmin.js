// Provisioning akun admin TAMBAHAN oleh operator (opsional). Dipakai
// backend/scripts/provision-admin.js:
//
//   ADMIN_EMAIL=admin@contoh.id ADMIN_PASSWORD='...' npm run provision-admin
//
// Keputusan pemilik (23 Desember 2026): akun bawaan admin/admin dari
// migrasi 1799 tetap dipakai apa adanya. Karena itu provisioning ini:
// - hanya berjalan bila operator menjalankannya secara eksplisit;
// - TIDAK menonaktifkan, mengganti password, atau mengubah akun bawaan
//   "admin" dalam keadaan apa pun (ADMIN_EMAIL="admin" ditolak);
// - hanya membuat/memperbarui akun admin lain dengan email valid
//   (hash password diganti, role=admin, status active, email dianggap
//   terverifikasi).
// Password minimal 12 karakter dan bukan password bawaan/umum.
import bcrypt from "bcrypt";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WEAK = new Set([
  "admin", "admin123", "password", "password123", "123456789012",
  "rentgo123456", "changeme1234",
]);

export function validateProvisionInput({ email, password, nama }) {
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (cleanEmail === "admin") {
    throw new Error(
      'ADMIN_EMAIL tidak boleh "admin": akun bawaan admin/admin tidak diubah oleh provisioning. ' +
        "Pakai alamat email lain untuk akun admin tambahan, atau ganti password lewat menu Ganti Password di aplikasi."
    );
  }
  if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
    throw new Error("ADMIN_EMAIL wajib berupa alamat email valid untuk akun admin tambahan.");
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
 * @returns {Promise<{account: object, created: boolean}>}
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
                updated_at = now()
          WHERE id = $1
          RETURNING id, nama, email, role, account_status`,
        [existing.rows[0].id, nama, passwordHash]
      );
      account = updated.rows[0];
    } else {
      const inserted = await client.query(
        `INSERT INTO "daftar_akun"
           (nama, email, password_hash, role, account_status, email_verified_at)
         VALUES ($1, $2, $3, 'admin', 'active', now())
         RETURNING id, nama, email, role, account_status`,
        [nama, email, passwordHash]
      );
      account = inserted.rows[0];
      created = true;
    }

    await client.query("COMMIT");
    return { account, created };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
