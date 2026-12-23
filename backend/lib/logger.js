// Logging terstruktur (satu baris JSON per kejadian) agar mudah dicari di
// log Render/hosting lain. Setiap request punya request-id; error dicatat
// dengan stack + path + request-id, TANPA membocorkan secret: nilai kunci
// sensitif (password/token/secret/cookie/authorization/dll) selalu
// diganti "[REDACTED]", dan query string tidak pernah dicatat (bisa berisi
// token). Level diatur env LOG_LEVEL (debug|info|warn|error, default info;
// test default error agar output tes bersih).
import crypto from "node:crypto";

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

function threshold() {
  const raw = (process.env.LOG_LEVEL || "").toLowerCase();
  if (LEVELS[raw]) return LEVELS[raw];
  return process.env.NODE_ENV === "test" ? LEVELS.error : LEVELS.info;
}

const SENSITIVE_KEY =
  /(pass(word)?|secret|token|authorization|cookie|api[-_]?key|service[-_]?role|database[-_]?url|session|credential|private)/i;
// Pola nilai yang mirip secret di dalam string bebas (mis. URL berkredensial).
const SENSITIVE_VALUE =
  /([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+:[^/@\s]+@/gi;

export function redact(value, depth = 0) {
  if (depth > 6) return "[TRUNCATED]";
  if (typeof value === "string") {
    return value.replace(SENSITIVE_VALUE, "$1[REDACTED]@");
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, v] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key) ? "[REDACTED]" : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function log(level, event, fields = {}) {
  if ((LEVELS[level] ?? LEVELS.info) < threshold()) return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...redact(fields),
  };
  const line = JSON.stringify(entry);
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

/** Catat error dengan stack + konteks request (tanpa query string/secret). */
export function logError(req, event, error, fields = {}) {
  log("error", event, {
    requestId: req?.requestId,
    method: req?.method,
    path: req?.path,
    userId: req?.user?.id ?? req?.session?.userId,
    errorName: error?.name,
    errorMessage: error?.message,
    stack: error?.stack,
    ...fields,
  });
}

const REQUEST_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$/;

/**
 * Middleware: tetapkan request-id (hormati X-Request-Id yang sah dari
 * proxy/klien, selain itu buat UUID), kembalikan di header respons, dan
 * catat satu baris per request selesai (method, path tanpa query, status,
 * durasi, userId bila login).
 */
export function requestContext(req, res, next) {
  const incoming = req.get("x-request-id");
  req.requestId =
    incoming && REQUEST_ID_RE.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader("X-Request-Id", req.requestId);
  const started = process.hrtime.bigint();
  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    log(res.statusCode >= 500 ? "error" : "info", "http_request", {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 10) / 10,
      userId: req.user?.id ?? req.session?.userId,
    });
  });
  next();
}
