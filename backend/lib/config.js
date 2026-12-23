// Konfigurasi runtime terpusat. Tujuan: keamanan sesi production tidak
// mati diam-diam hanya karena NODE_ENV lupa diatur.
//
// Aturan:
// - NODE_ENV=production  -> mode production penuh (secret ketat, cookie
//   secure, trust proxy).
// - NODE_ENV tidak diatur tetapi ada sinyal production (cookie secure
//   diminta, FRONTEND_ORIGIN https non-localhost, atau DATABASE_URL
//   non-localhost) -> diperlakukan sebagai production + peringatan keras.
// - NODE_ENV=development/test -> mode lokal; secret fallback hanya di sini.
// - NODE_ENV nilai lain -> error (salah ketik tidak boleh diam-diam lokal).

const PLACEHOLDER_PATTERNS = [
  /ganti[-_ ]?dengan/i,
  /placeholder/i,
  /changeme/i,
  /change[-_ ]?me/i,
  /^secret/i,
  /rent-?go[-_ ]?dev/i,
  /dev[-_ ]?secret/i,
  /contoh/i,
  /example/i,
  /isi[-_ ]/i,
  /your[-_ ]/i,
  /replace[-_ ]?with/i,
  /x{8,}/i,
];

export function isPlaceholderSecret(value) {
  if (typeof value !== "string" || !value) return true;
  return PLACEHOLDER_PATTERNS.some((re) => re.test(value));
}

function isLocalHost(hostname) {
  return ["localhost", "127.0.0.1", "::1"].includes(hostname);
}

function productionSignals(env) {
  const signals = [];
  if (env.SESSION_COOKIE_SECURE === "true") signals.push("SESSION_COOKIE_SECURE=true");
  for (const origin of (env.FRONTEND_ORIGIN || "").split(",")) {
    try {
      const url = new URL(origin.trim());
      if (url.protocol === "https:" && !isLocalHost(url.hostname)) {
        signals.push(`FRONTEND_ORIGIN=${origin.trim()}`);
      }
    } catch {
      // origin tidak valid ditangani di tempat lain
    }
  }
  if (env.DATABASE_URL) {
    try {
      const url = new URL(env.DATABASE_URL);
      if (!isLocalHost(url.hostname)) signals.push("DATABASE_URL non-localhost");
    } catch {
      // URL rusak akan gagal saat koneksi DB
    }
  }
  return signals;
}

function parseTrustProxy(env, isProduction) {
  const raw = env.TRUST_PROXY;
  if (raw === undefined || raw === "") return isProduction ? 1 : false;
  if (raw === "true") return 1;
  if (raw === "false" || raw === "0") return false;
  const n = Number(raw);
  if (Number.isInteger(n) && n >= 0) return n;
  throw new Error("TRUST_PROXY harus berupa angka hop proxy, true, atau false.");
}

/**
 * @returns {{nodeEnv:string,isProduction:boolean,inferredProduction:boolean,
 *   sessionSecret:string,cookieSecure:boolean,sameSite:string,trustProxy:*,
 *   warnings:string[]}}
 */
export function resolveRuntimeConfig(env = process.env) {
  const warnings = [];
  const rawNodeEnv = (env.NODE_ENV || "").trim().toLowerCase();
  if (rawNodeEnv && !["development", "test", "production"].includes(rawNodeEnv)) {
    throw new Error(
      `NODE_ENV="${env.NODE_ENV}" tidak dikenal. Pakai development, test, atau production.`
    );
  }

  let isProduction = rawNodeEnv === "production";
  let inferredProduction = false;
  if (!rawNodeEnv) {
    const signals = productionSignals(env);
    if (signals.length) {
      isProduction = true;
      inferredProduction = true;
      warnings.push(
        `NODE_ENV tidak diatur tetapi terdeteksi sinyal production (${signals.join(", ")}); ` +
          "mode production diberlakukan. Atur NODE_ENV=production secara eksplisit."
      );
    } else {
      warnings.push("NODE_ENV tidak diatur; memakai mode development lokal.");
    }
  }

  const sessionSecret = env.SESSION_SECRET;
  if (isProduction) {
    if (!sessionSecret) {
      throw new Error("SESSION_SECRET wajib diatur pada environment production.");
    }
    if (sessionSecret.length < 32) {
      throw new Error("SESSION_SECRET minimal 32 karakter pada environment production.");
    }
    if (isPlaceholderSecret(sessionSecret)) {
      throw new Error(
        "SESSION_SECRET masih berupa placeholder/contoh. Buat secret acak baru " +
          '(mis. node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))").'
      );
    }
    if (env.SESSION_COOKIE_SECURE === "false") {
      throw new Error(
        "SESSION_COOKIE_SECURE=false tidak diizinkan di production; cookie sesi wajib secure (HTTPS)."
      );
    }
  } else if (!sessionSecret || isPlaceholderSecret(sessionSecret)) {
    warnings.push(
      "SESSION_SECRET belum diatur/placeholder; memakai secret fallback khusus development. " +
        "Jangan pakai konfigurasi ini di production."
    );
  }

  const sameSite = (env.SESSION_SAME_SITE || "lax").toLowerCase();
  if (!["lax", "strict", "none"].includes(sameSite)) {
    throw new Error("SESSION_SAME_SITE harus lax, strict, atau none.");
  }
  const cookieSecure = isProduction || env.SESSION_COOKIE_SECURE === "true";
  if (sameSite === "none" && !cookieSecure) {
    throw new Error("SESSION_SAME_SITE=none mewajibkan SESSION_COOKIE_SECURE=true (dan HTTPS).");
  }

  const trustProxy = parseTrustProxy(env, isProduction);
  if (isProduction && trustProxy === false) {
    warnings.push(
      "TRUST_PROXY=false di production: req.ip adalah IP proxy, rate limit login " +
        "menjadi global. Hanya matikan bila backend memang tidak di belakang proxy."
    );
  }

  return {
    nodeEnv: rawNodeEnv || (isProduction ? "production" : "development"),
    isProduction,
    inferredProduction,
    sessionSecret: sessionSecret && !isPlaceholderSecret(sessionSecret)
      ? sessionSecret
      : isProduction
        ? sessionSecret
        : "rent-go-dev-secret-hanya-untuk-lokal",
    cookieSecure,
    sameSite,
    trustProxy,
    warnings,
  };
}

let cached = null;
export function runtimeConfig() {
  if (!cached) {
    cached = resolveRuntimeConfig(process.env);
    for (const warning of cached.warnings) console.warn(`[config] ${warning}`);
  }
  return cached;
}
