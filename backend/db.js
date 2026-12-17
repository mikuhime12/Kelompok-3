import pg from "pg";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

dotenv.config({
  path: fileURLToPath(new URL("./.env", import.meta.url)),
});

const { Pool } = pg;

// Prioritas: DATABASE_URL (Supabase / hosting) -> variabel DB_* (PostgreSQL lokal).
const rawConnectionString = process.env.DATABASE_URL;
// Parameter ?sslmode=... di URL (dibutuhkan node-pg-migrate) dibuang di sini agar tidak menimpa
// pengaturan SSL di bawah (pg memberi prioritas pada URL, dan "require" memverifikasi sertifikat ketat).
const connectionString = rawConnectionString
  ? rawConnectionString.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, "")
  : rawConnectionString;

if (!connectionString && !process.env.DB_PASSWORD) {
  throw new Error(
    "Koneksi database belum diatur. Isi DATABASE_URL (Supabase) atau DB_* (lokal) di backend/.env"
  );
}

// Supabase mewajibkan SSL. Lokal (localhost) tidak memakai SSL.
const isLocalUrl = connectionString
  ? /@(localhost|127\.0\.0\.1)(:|\/)/.test(connectionString)
  : true;
const useSsl = process.env.DB_SSL
  ? process.env.DB_SSL === "true"
  : Boolean(connectionString) && !isLocalUrl;

const pool = new Pool({
  ...(connectionString
    ? { connectionString }
    : {
        host: process.env.DB_HOST || "localhost",
        port: Number(process.env.DB_PORT || 5432),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME || "Rent_Go",
      }),
  ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on("error", (error) => {
  console.error("Kesalahan PostgreSQL:", error.message);
});

export default pool;
