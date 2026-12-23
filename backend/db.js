import pg from "pg";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { runtimeConfig } from "./lib/config.js";
import { resolveDbSsl } from "./lib/dbSsl.js";

dotenv.config({
  path: fileURLToPath(new URL("./.env", import.meta.url)),
});

const { Pool } = pg;

// Prioritas: DATABASE_URL (Supabase / hosting) -> variabel DB_* (PostgreSQL lokal).
const rawConnectionString = process.env.DATABASE_URL;
// Parameter ?sslmode=... di URL (dibutuhkan node-pg-migrate) dibuang dari
// string koneksi agar tidak menimpa opsi SSL eksplisit di bawah; nilainya
// tetap dibaca resolveDbSsl untuk menentukan kebijakan verifikasi.
const connectionString = rawConnectionString
  ? rawConnectionString.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, "")
  : rawConnectionString;

if (!connectionString && !process.env.DB_PASSWORD) {
  throw new Error(
    "Koneksi database belum diatur. Isi DATABASE_URL (Supabase) atau DB_* (lokal) di backend/.env"
  );
}

const { ssl, warnings } = resolveDbSsl(process.env, rawConnectionString, {
  isProduction: runtimeConfig().isProduction,
});
for (const warning of warnings) console.warn(`[db] ${warning}`);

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
  ...(ssl ? { ssl } : {}),
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on("error", (error) => {
  console.error("Kesalahan PostgreSQL:", error.message);
});

export default pool;
