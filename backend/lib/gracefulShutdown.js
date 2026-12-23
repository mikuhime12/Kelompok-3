// Graceful shutdown untuk Render/hosting lain: saat SIGTERM/SIGINT,
// berhenti menerima koneksi baru, selesaikan request yang berjalan,
// hentikan job berkala, tutup pool database, lalu keluar. Bila ada
// koneksi menggantung melewati batas waktu, paksa keluar agar deploy
// tidak macet.
import { log } from "./logger.js";

export function createShutdownHandler({
  server,
  pool,
  timer,
  timeoutMs = 10_000,
  exit = (code) => process.exit(code),
}) {
  let shuttingDown = false;
  return async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    log("info", "shutdown_started", { signal, timeoutMs });
    if (timer) clearInterval(timer);

    const force = setTimeout(() => {
      log("error", "shutdown_forced", { signal });
      exit(1);
    }, timeoutMs);
    force.unref?.();

    try {
      await new Promise((resolve) => server.close(() => resolve()));
      await pool.end();
      clearTimeout(force);
      log("info", "shutdown_complete", { signal });
      exit(0);
    } catch (error) {
      clearTimeout(force);
      log("error", "shutdown_failed", {
        signal,
        errorMessage: error?.message,
        stack: error?.stack,
      });
      exit(1);
    }
  };
}

export function installGracefulShutdown(options) {
  const handler = createShutdownHandler(options);
  process.on("SIGTERM", () => handler("SIGTERM"));
  process.on("SIGINT", () => handler("SIGINT"));
  return handler;
}
