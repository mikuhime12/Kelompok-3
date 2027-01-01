// Integrasi Sentry backend memakai SDK resmi @sentry/node.
// DSN diisi lewat env hosting Railway (SENTRY_DSN), tidak pernah ditulis
// di repo. Bila DSN kosong/tidak valid -> no-op total (SDK tidak
// diinisialisasi, aplikasi jalan seperti biasa).
// Opsional: SENTRY_ENVIRONMENT (default NODE_ENV), SENTRY_RELEASE.
import * as Sentry from "@sentry/node";
import { log, redact } from "./logger.js";

/** DSN dianggap sah bila URL https dengan public key dan project id angka. */
export function isValidSentryDsn(dsn) {
  if (typeof dsn !== "string" || !dsn.trim()) return false;
  try {
    const url = new URL(dsn.trim());
    const projectId = url.pathname.replace(/\//g, "");
    if (!url.username || !/^\d+$/.test(projectId)) return false;
    return url.protocol === "https:" || url.hostname === "localhost";
  } catch {
    return false;
  }
}

export function sentryEnabled(env = process.env) {
  return isValidSentryDsn(env.SENTRY_DSN);
}

let initialized = false;
let warnedInvalid = false;

/** Inisialisasi SDK Sentry. Aman dipanggil walau DSN kosong. */
export function initSentry(env = process.env) {
  if (initialized) return true;
  const dsn = env.SENTRY_DSN;
  if (!dsn) return false;
  if (!isValidSentryDsn(dsn)) {
    if (!warnedInvalid) {
      warnedInvalid = true;
      log("warn", "sentry_dsn_invalid", {
        message: "SENTRY_DSN tidak valid; Sentry dinonaktifkan (no-op).",
      });
    }
    return false;
  }
  Sentry.init({
    dsn: dsn.trim(),
    environment: env.SENTRY_ENVIRONMENT || env.NODE_ENV || "development",
    ...(env.SENTRY_RELEASE ? { release: env.SENTRY_RELEASE } : {}),
    // Hanya error monitoring; tracing dimatikan agar kuota paket
    // gratis hemat.
    tracesSampleRate: 0,
  });
  initialized = true;
  return true;
}

/**
 * Kirim satu error ke Sentry lewat SDK. Mengembalikan true bila event
 * diteruskan ke SDK, false bila no-op (DSN kosong/tidak valid).
 */
export function captureException(error, context = {}, { env = process.env } = {}) {
  if (!initSentry(env)) return false;
  Sentry.captureException(error, {
    tags: {
      requestId: context.requestId,
      path: context.path,
      method: context.method,
    },
    extra: redact(context.extra ?? {}),
  });
  return true;
}
