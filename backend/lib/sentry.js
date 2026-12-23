// Integrasi Sentry sisi kode (backend) tanpa dependensi SDK tambahan:
// mengirim event error ke endpoint envelope Sentry memakai DSN dari env
// SENTRY_DSN. Bila DSN kosong/tidak valid -> no-op total (tidak ada
// request keluar, aplikasi jalan seperti biasa). DSN tidak pernah
// ditulis di repo; isi hanya di env hosting (Render).
// Opsional: SENTRY_ENVIRONMENT (default NODE_ENV), SENTRY_RELEASE.
import crypto from "node:crypto";
import { log, redact } from "./logger.js";

/** Parse DSN Sentry -> { envelopeUrl, publicKey } atau null bila tidak sah. */
export function parseSentryDsn(dsn) {
  if (typeof dsn !== "string" || !dsn.trim()) return null;
  try {
    const url = new URL(dsn.trim());
    const projectId = url.pathname.replace(/\//g, "");
    if (!url.username || !/^\d+$/.test(projectId)) return null;
    if (url.protocol !== "https:" && url.hostname !== "localhost") return null;
    return {
      envelopeUrl: `${url.protocol}//${url.host}/api/${projectId}/envelope/`,
      publicKey: url.username,
    };
  } catch {
    return null;
  }
}

let warnedInvalid = false;

export function sentryEnabled(env = process.env) {
  return parseSentryDsn(env.SENTRY_DSN) !== null;
}

/**
 * Kirim satu error ke Sentry (fire-and-forget, timeout 3 detik, kegagalan
 * pengiriman hanya dicatat di log). Mengembalikan true bila pengiriman
 * dicoba, false bila no-op. `fetchImpl` bisa disuntik untuk tes.
 */
export function captureException(error, context = {}, { env = process.env, fetchImpl = fetch } = {}) {
  const raw = env.SENTRY_DSN;
  if (!raw) return false;
  const parsed = parseSentryDsn(raw);
  if (!parsed) {
    if (!warnedInvalid) {
      warnedInvalid = true;
      log("warn", "sentry_dsn_invalid", {
        message: "SENTRY_DSN tidak valid; Sentry dinonaktifkan (no-op).",
      });
    }
    return false;
  }

  const eventId = crypto.randomBytes(16).toString("hex");
  const event = {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: "node",
    level: "error",
    environment: env.SENTRY_ENVIRONMENT || env.NODE_ENV || "development",
    ...(env.SENTRY_RELEASE ? { release: env.SENTRY_RELEASE } : {}),
    exception: {
      values: [
        {
          type: error?.name || "Error",
          value: String(error?.message || error || "Unknown error").slice(0, 1000),
          stacktrace: error?.stack
            ? { frames: [{ filename: "backend", function: String(error.stack).slice(0, 4000) }] }
            : undefined,
        },
      ],
    },
    tags: { requestId: context.requestId, path: context.path, method: context.method },
    extra: redact(context.extra ?? {}),
  };
  const envelope = [
    JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() }),
    JSON.stringify({ type: "event" }),
    JSON.stringify(event),
  ].join("\n");

  Promise.resolve()
    .then(() =>
      fetchImpl(parsed.envelopeUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-sentry-envelope",
          "X-Sentry-Auth":
            `Sentry sentry_version=7, sentry_client=rent-go-backend/1.0, ` +
            `sentry_key=${parsed.publicKey}`,
        },
        body: envelope,
        signal: AbortSignal.timeout(3000),
      })
    )
    .catch((sendError) => {
      log("warn", "sentry_send_failed", { errorMessage: sendError?.message });
    });
  return true;
}
