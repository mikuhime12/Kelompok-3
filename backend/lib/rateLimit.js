// Pembatas laju sederhana (in-memory, per IP) tanpa dependensi tambahan.
// Cukup untuk satu instance server. Bila backend dijalankan >1 instance,
// ganti dengan penyimpanan bersama (mis. tabel Postgres / Redis).

export function createRateLimiter({ windowMs, max, message, keyFn }) {
  const hits = new Map(); // key -> { count, resetAt }

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, Math.min(windowMs, 60_000));
  timer.unref?.();

  const middleware = (req, res, next) => {
    const now = Date.now();
    const key = keyFn ? keyFn(req) : req.ip;
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, max - entry.count)));

    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({
        message: message || "Terlalu banyak percobaan. Coba lagi nanti.",
        error: { code: "RATE_LIMITED", message: message || "Terlalu banyak percobaan. Coba lagi nanti." },
      });
    }
    return next();
  };

  middleware.reset = () => hits.clear();
  return middleware;
}

// 10 percobaan login / 15 menit per IP.
export const loginLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  message: "Terlalu banyak percobaan login. Coba lagi dalam beberapa menit.",
});

// 5 registrasi / jam per IP.
export const registerLimiter = createRateLimiter({
  windowMs: 60 * 60_000,
  max: 5,
  message: "Terlalu banyak percobaan registrasi. Coba lagi nanti.",
});

// 30 pembuatan booking / 10 menit per IP.
export const bookingLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 30,
  message: "Terlalu banyak permintaan pemesanan. Coba lagi nanti.",
});

// 60 pengecekan/pembatalan pesanan via kode akses / 10 menit per IP (mencegah tebak token).
export const lookupLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 60,
  message: "Terlalu banyak pengecekan pesanan. Coba lagi nanti.",
});

// 5 permintaan email (kirim ulang verifikasi / reset password) / jam per IP,
// dihitung terpisah per email tujuan agar satu alamat tidak bisa dibanjiri.
const emailKey = (req) =>
  `${req.ip}:${String(req.body?.email || "").trim().toLowerCase()}`;
export const emailActionLimiter = createRateLimiter({
  windowMs: 60 * 60_000,
  max: 5,
  message: "Terlalu banyak permintaan email. Coba lagi nanti.",
  keyFn: emailKey,
});

// 20 percobaan memakai token verifikasi/reset / 15 menit per IP.
export const tokenLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 20,
  message: "Terlalu banyak percobaan. Coba lagi nanti.",
});
