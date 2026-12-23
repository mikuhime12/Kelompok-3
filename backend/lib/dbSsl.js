// Resolusi opsi SSL PostgreSQL (pg).
//
// Kebijakan:
// - Database lokal: tanpa SSL (kecuali DB_SSL=true).
// - Database remote: SSL dengan verifikasi sertifikat (rejectUnauthorized)
//   secara bawaan. CA khusus penyedia (mis. Supabase) bisa diberikan lewat
//   DB_CA_CERT (isi PEM) atau DB_CA_CERT_PATH (path file PEM).
// - sslmode di DATABASE_URL dihormati: verify-full/verify-ca/require ->
//   verifikasi; no-verify -> TANPA verifikasi, hanya diizinkan di luar
//   production, atau di production bila DB_SSL_ALLOW_NO_VERIFY=true
//   diatur eksplisit (fallback terdokumentasi, dengan peringatan keras).
// - DB_SSL=false pada database remote di production ditolak.
import { readFileSync } from "node:fs";

function isLocalHost(hostname) {
  return ["localhost", "127.0.0.1", "::1"].includes(hostname);
}

export function parseSslMode(connectionString) {
  if (!connectionString) return null;
  try {
    return new URL(connectionString).searchParams.get("sslmode");
  } catch {
    const match = connectionString.match(/[?&]sslmode=([^&]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }
}

function loadCa(env, readFile = readFileSync) {
  if (env.DB_CA_CERT) {
    // Izinkan PEM satu baris dengan \n literal dari secret manager.
    return env.DB_CA_CERT.replace(/\\n/g, "\n");
  }
  if (env.DB_CA_CERT_PATH) {
    try {
      return readFile(env.DB_CA_CERT_PATH, "utf8");
    } catch (error) {
      throw new Error(`DB_CA_CERT_PATH tidak bisa dibaca: ${error.message}`);
    }
  }
  return undefined;
}

/**
 * @returns {{ssl: object|false, warnings: string[]}}
 * ssl=false berarti tanpa SSL; selain itu objek opsi untuk pg Pool.
 */
export function resolveDbSsl(env, connectionString, { isProduction = false, readFile } = {}) {
  const warnings = [];
  let remote = false;
  if (connectionString) {
    try {
      remote = !isLocalHost(new URL(connectionString).hostname);
    } catch {
      remote = true;
    }
  }

  const sslMode = parseSslMode(connectionString);
  const dbSsl = env.DB_SSL;

  if (dbSsl === "false" || sslMode === "disable") {
    if (remote && isProduction) {
      throw new Error(
        "SSL database dimatikan (DB_SSL=false/sslmode=disable) untuk database remote di production. " +
          "Aktifkan SSL dengan verifikasi (sslmode=verify-full + DB_CA_CERT_PATH bila perlu)."
      );
    }
    if (remote) warnings.push("SSL database dimatikan untuk database remote (hanya untuk development).");
    return { ssl: false, warnings };
  }

  const useSsl = dbSsl === "true" || Boolean(sslMode && sslMode !== "disable") || remote;
  if (!useSsl) return { ssl: false, warnings };

  if (sslMode === "no-verify" || env.DB_SSL_ALLOW_NO_VERIFY === "true") {
    if (isProduction && env.DB_SSL_ALLOW_NO_VERIFY !== "true") {
      throw new Error(
        "sslmode=no-verify tidak diizinkan di production. Pakai sslmode=verify-full " +
          "dan berikan CA penyedia lewat DB_CA_CERT_PATH/DB_CA_CERT, atau — hanya bila " +
          "benar-benar terpaksa — atur DB_SSL_ALLOW_NO_VERIFY=true secara eksplisit."
      );
    }
    warnings.push(
      "SSL database TANPA verifikasi sertifikat (no-verify). Koneksi terenkripsi tetapi " +
        "identitas server tidak dibuktikan; ganti ke verify-full + CA penyedia."
    );
    return { ssl: { rejectUnauthorized: false }, warnings };
  }

  const ca = loadCa(env, readFile);
  return {
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    warnings,
  };
}
