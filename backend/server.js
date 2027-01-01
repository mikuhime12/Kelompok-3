import app from "./app.js";
import pool from "./db.js";
import { expireStalePending } from "./lib/bookingExpiry.js";
import { log } from "./lib/logger.js";
import { installGracefulShutdown } from "./lib/gracefulShutdown.js";
import { captureException, initSentry, sentryEnabled } from "./lib/sentry.js";

initSentry();

const PORT = Number(process.env.PORT || 3000);

// Error tak tertangkap tetap dicatat + dikirim ke Sentry (bila DSN diatur)
// sebelum proses keluar; hosting (Railway) akan me-restart instance.
process.on("uncaughtException", (error) => {
  log("error", "uncaught_exception", {
    errorMessage: error?.message,
    stack: error?.stack,
  });
  captureException(error, { path: "uncaughtException" });
  setTimeout(() => process.exit(1), 250).unref?.();
});
process.on("unhandledRejection", (reason) => {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  log("error", "unhandled_rejection", {
    errorMessage: error.message,
    stack: error.stack,
  });
  captureException(error, { path: "unhandledRejection" });
});

const server = app.listen(PORT, async () => {
  log("info", "server_started", {
    port: PORT,
    nodeEnv: process.env.NODE_ENV || "development",
    sentry: sentryEnabled() ? "enabled" : "disabled (SENTRY_DSN kosong)",
  });

  try {
    await pool.query("SELECT 1");
    log("info", "database_connected", {});
  } catch (error) {
    // Proses tetap hidup agar /healthz menjawab, tetapi /readyz (health
    // check Render) gagal sampai database bisa dihubungi.
    log("error", "database_connection_failed", {
      errorMessage: error?.message,
      stack: error?.stack,
    });
    captureException(error, { path: "startup/database" });
  }

  // Job pembersih expiry booking pending (#47): sapu saat start lalu tiap
  // 5 menit, tanpa layanan eksternal. Lazy expiry di jalur baca/cek stok
  // tetap berjalan di antaranya, jadi stok tidak menunggu job ini.
  const sweep = async () => {
    try {
      const expired = await expireStalePending(pool);
      if (expired > 0) {
        log("info", "booking_expiry_sweep", { expired });
      }
    } catch (error) {
      log("error", "booking_expiry_sweep_failed", {
        errorMessage: error?.message,
        stack: error?.stack,
      });
    }
  };
  await sweep();
  const timer = setInterval(sweep, 5 * 60_000);
  timer.unref?.();

  // SIGTERM (deploy/restart Render): selesaikan request berjalan, tutup
  // pool, keluar bersih. Batas 10 detik lalu paksa keluar.
  installGracefulShutdown({ server, pool, timer });
});
