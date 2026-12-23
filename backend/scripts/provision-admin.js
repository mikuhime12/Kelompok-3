#!/usr/bin/env node
// Provision akun admin dari environment operator (tanpa menaruh password
// di kode/repo):
//
//   ADMIN_EMAIL=admin@contoh.id ADMIN_PASSWORD='password-kuat-min-12' \
//     npm run provision-admin
//
// ADMIN_NAME opsional. Bersihkan ADMIN_PASSWORD dari environment setelah
// selesai. Lihat lib/provisionAdmin.js untuk perilaku lengkapnya
// (termasuk menonaktifkan akun bawaan admin/admin bila email lain dipakai).
import pool from "../db.js";
import { provisionAdmin } from "../lib/provisionAdmin.js";

try {
  const { account, created, suspendedDefaultAdmin } = await provisionAdmin(pool, {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
    nama: process.env.ADMIN_NAME,
  });
  console.log(
    `Akun admin ${created ? "dibuat" : "diperbarui"}: ${account.email} (id ${account.id}, role ${account.role}).`
  );
  if (suspendedDefaultAdmin) {
    console.log(
      "Akun bawaan admin/admin dinonaktifkan (suspended) karena masih memakai password bawaan."
    );
  }
  console.log("Selesai. Hapus ADMIN_PASSWORD dari environment/secret manager sekarang.");
} catch (error) {
  console.error(`Provisioning admin gagal: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end().catch(() => {});
}
