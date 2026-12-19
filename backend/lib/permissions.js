import pool from "../db.js";

/**
 * Katalog izin halaman admin. Setiap izin mengatur satu bagian:
 * ".view" = boleh melihat, ".manage" = boleh mengubah.
 * Role "admin" selalu memiliki semua izin (agar tidak terkunci dari sistem);
 * role lain diatur lewat tabel role_permissions dari halaman Role & Izin.
 */
export const PERMISSIONS = [
  { key: "dashboard.view", label: "Lihat dashboard & grafik", group: "Dashboard" },
  { key: "users.view", label: "Lihat daftar & detail pengguna", group: "Pengguna" },
  { key: "users.manage", label: "Ubah role & status akun pengguna", group: "Pengguna" },
  { key: "roles.manage", label: "Atur role & izin", group: "Role & Izin" },
  { key: "vehicles.view", label: "Lihat data produk mobil", group: "Produk Mobil" },
  { key: "vehicles.manage", label: "Tambah, ubah & hapus produk mobil", group: "Produk Mobil" },
  { key: "transactions.view", label: "Lihat transaksi & detail laporan", group: "Transaksi" },
  { key: "transactions.manage", label: "Ubah status transaksi & pembayaran", group: "Transaksi" },
  { key: "reports.export", label: "Ekspor laporan (Excel/PDF)", group: "Transaksi" },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);
export const ROLES = ["admin", "perental", "client"];

/** Izin bawaan bila baris di role_permissions belum ada. */
export const ROLE_DEFAULTS = {
  admin: [...PERMISSION_KEYS],
  perental: [
    "dashboard.view",
    "vehicles.view",
    "vehicles.manage",
    "transactions.view",
    "reports.export",
  ],
  client: [],
};

/** Daftar izin efektif satu role (array key). */
export async function getRolePermissions(role) {
  if (role === "admin") return [...PERMISSION_KEYS];
  const defaults = new Set(ROLE_DEFAULTS[role] ?? []);
  const { rows } = await pool.query(
    "SELECT permission, allowed FROM role_permissions WHERE role = $1",
    [role]
  );
  for (const row of rows) {
    if (!PERMISSION_KEYS.includes(row.permission)) continue;
    if (row.allowed) defaults.add(row.permission);
    else defaults.delete(row.permission);
  }
  return PERMISSION_KEYS.filter((key) => defaults.has(key));
}

export async function hasAnyPermission(role, permissions) {
  if (role === "admin") return true;
  const owned = new Set(await getRolePermissions(role));
  return permissions.some((permission) => owned.has(permission));
}
