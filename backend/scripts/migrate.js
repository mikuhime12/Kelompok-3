// Menjalankan migrasi node-pg-migrate tanpa bergantung file .env:
// - Lokal: backend/.env dimuat bila ada (dotenv), DATABASE_URL atau DB_*.
// - Production (Render): env berasal dari dashboard hosting, tidak ada
//   file .env — script lama `--envPath .env` berisiko gagal di sana.
// - Supabase pooler mode transaksi (port 6543) tidak cocok untuk migrasi:
//   advisory lock node-pg-migrate bisa nyangkut karena koneksi berpindah
//   sesi, sehingga migrasi berikutnya gagal "Another migration is already
//   running". Khusus proses migrasi, URL pooler diubah ke mode sesi
//   (port 5432). DATABASE_URL di .env / env hosting tidak diubah, dan
//   backend sehari-hari tetap memakai pooler transaksi.
// Pemakaian: node scripts/migrate.js [up|down]   (default up)
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import dotenv from "dotenv";

/**
 * Sesuaikan DATABASE_URL khusus untuk proses migrasi.
 * Hanya URL host pooler Supabase (*.pooler.supabase.com) port 6543 yang
 * diubah: port menjadi 5432 (mode sesi) dan parameter pgbouncer dihapus.
 * URL lain dikembalikan apa adanya. Fungsi ini tidak mencetak URL.
 */
export function sesuaikanUrlMigrasi(databaseUrl) {
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    return databaseUrl;
  }
  const hostPoolerSupabase =
    url.hostname === "pooler.supabase.com" ||
    url.hostname.endsWith(".pooler.supabase.com");
  if (!hostPoolerSupabase || url.port !== "6543") {
    return databaseUrl;
  }
  url.port = "5432";
  url.searchParams.delete("pgbouncer");
  return url.toString();
}

function main() {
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
    env: {
      ...process.env,
      DATABASE_URL: sesuaikanUrlMigrasi(process.env.DATABASE_URL),
    },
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
}

const dijalankanLangsung =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (dijalankanLangsung) main();
