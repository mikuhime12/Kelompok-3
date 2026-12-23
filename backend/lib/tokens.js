// Token sekali pakai (verifikasi email, reset password, kode akses booking).
// Yang disimpan di database hanya hash SHA-256-nya; token asli hanya
// dikirim sekali ke pemiliknya (email / respons pembuatan booking).
import crypto from "node:crypto";

export function createToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("hex");
}

export function hashToken(token) {
  return crypto.createHash("sha256").update(String(token), "utf8").digest("hex");
}

export function tokenHashMatches(storedHash, givenToken) {
  if (!storedHash || !givenToken) return false;
  const a = Buffer.from(String(storedHash));
  const b = Buffer.from(hashToken(givenToken));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
