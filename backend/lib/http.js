// Helper respons & error untuk endpoint /api.
// Bentuk sukses : { data } atau { data, meta }
// Bentuk error  : { error: { code, message, details?, requestId } }
// Endpoint auth lama juga menyertakan { message } di level atas untuk
// kompatibilitas frontend, tetapi selalu disertai bentuk error di atas.
//
// Konvensi status (didokumentasikan di backend/API_CONTRACT.md):
// - 400 input/filter query tidak valid & kesalahan auth lama (format).
// - 422 validasi field body (details per field).
// - 401 belum login/kredensial salah, 403 tidak berizin/origin ditolak,
//   404 tidak ditemukan, 409 konflik state, 413/415 upload, 429 rate limit.
import { logError } from "./logger.js";
import { captureException } from "./sentry.js";

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const validationError = (details) =>
  new ApiError(422, "VALIDATION_ERROR", "Data yang dikirim tidak valid.", details);

export const notFound = (code, message) => new ApiError(404, code, message);

export const sendData = (res, data, status = 200) =>
  res.status(status).json({ data });

export const sendList = (res, data, meta) => res.status(200).json({ data, meta });

export function apiNotFound(req, res) {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "Endpoint tidak ditemukan.",
      requestId: req.requestId,
    },
  });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) {
    const error = { code: err.code, message: err.message, requestId: req.requestId };
    if (err.details) error.details = err.details;
    return res.status(err.status).json({ error });
  }

  // Error berstatus eksplisit dari middleware (mis. CORS 403 di app.js).
  if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({
      error: {
        code: err.code || "REQUEST_REJECTED",
        message: err.message || "Permintaan ditolak.",
        requestId: req.requestId,
      },
    });
  }

  // JSON body rusak (dilempar express.json)
  if (err?.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(400).json({
      error: { code: "INVALID_JSON", message: "Body JSON tidak valid.", requestId: req.requestId },
    });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({
      error: { code: "PAYLOAD_TOO_LARGE", message: "Body terlalu besar.", requestId: req.requestId },
    });
  }

  logError(req, "unhandled_error", err);
  captureException(err, {
    requestId: req.requestId,
    method: req.method,
    path: req.path,
  });
  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Terjadi kesalahan pada server.",
      requestId: req.requestId,
    },
  });
}
