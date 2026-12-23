#!/usr/bin/env node
// Provision akun admin TAMBAHAN dari environment operator (opsional,
// tanpa menaruh password di kode/repo):
//
//   ADMIN_EMAIL=admin@contoh.id ADMIN_PASSWORD='password-kuat-min-12' \
//     npm run provision-admin
//
// ADMIN_NAME opsional. Bersihkan ADMIN_PASSWORD dari environment setelah
// selesai. Script ini tidak mengubah akun bawaan admin/admin sama
// sekali (ADMIN_EMAIL="admin" ditolak); lihat lib/provisionAdmin.js.
import pool from "../db.js";
import { provisionAdmin } from "../lib/provisionAdmin.js";

try {
  const { account, created } = await provisionAdmin(pool, {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
    nama: process.env.ADMIN_NAME,
  });
  console.log(
    `Akun admin tambahan ${created ? "dibuat" : "diperbarui"}: ${account.email} (id ${account.id}, role ${account.role}).`
  );
  console.log("Akun bawaan admin/admin tidak diubah.");
  console.log("Selesai. Hapus ADMIN_PASSWORD dari environment/secret manager sekarang.");
} catch (error) {
  console.error(`Provisioning admin gagal: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end().catch(() => {});
}
