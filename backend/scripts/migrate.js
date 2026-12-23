// Menjalankan migrasi node-pg-migrate tanpa bergantung file .env:
// - Lokal: backend/.env dimuat bila ada (dotenv), DATABASE_URL atau DB_*.
// - Production (Render): env berasal dari dashboard hosting, tidak ada
//   file .env — script lama `--envPath .env` berisiko gagal di sana.
// Pemakaian: node scripts/migrate.js [up|down]   (default up)
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const envPath = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(envPath)) dotenv.config({ path: envPath });

if (!process.env.DATABASE_URL) {
  if (process.env.DB_PASSWORD) {
    const user = encodeURIComponent(process.env.DB_USER || "postgres");
    const password = encodeURIComponent(process.env.DB_PASSWORD);
    const host = process.env.DB_HOST || "localhost";
    const port = process.env.DB_PORT || 5432;
    const name = process.env.DB_NAME || "Rent_Go";
    process.env.DATABASE_URL =
      `postgres://${user}:${password}@${host}:${port}/${name}`;
  } else {
    console.error(
      "DATABASE_URL belum diatur (dan DB_* lokal tidak lengkap). " +
        "Isi env hosting atau backend/.env terlebih dahulu."
    );
    process.exit(1);
  }
}

const direction = process.argv[2] === "down" ? "down" : "up";
const cli = fileURLToPath(
  new URL("../node_modules/node-pg-migrate/bin/node-pg-migrate.js", import.meta.url)
);
const backendDir = fileURLToPath(new URL("..", import.meta.url));

const child = spawn(process.execPath, [cli, direction], {
  cwd: backendDir,
  stdio: "inherit",
  env: process.env,
});
child.on("error", (error) => {
  console.error(`Gagal menjalankan node-pg-migrate: ${error.message}`);
  process.exit(1);
});
child.on("exit", (code, signal) => {
  if (signal) {
    console.error(`node-pg-migrate berhenti karena sinyal ${signal}.`);
    process.exit(1);
  }
  process.exit(code ?? 1);
});
