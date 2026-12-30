// Tes unit keamanan konfigurasi (#46): sesi production, SSL database,
// hash token, validasi provisioning admin, fallback mailer.
import test from "node:test";
import assert from "node:assert/strict";
import { isPlaceholderSecret, resolveRuntimeConfig } from "../lib/config.js";
import { parseSslMode, resolveDbSsl } from "../lib/dbSsl.js";
import { createToken, hashToken, tokenHashMatches } from "../lib/tokens.js";
import { validateProvisionInput } from "../lib/provisionAdmin.js";

const STRONG_SECRET = "a".repeat(16) + "0123456789abcdef" + "b".repeat(16);

test("config: production menolak secret kosong/pendek/placeholder", () => {
  assert.throws(
    () => resolveRuntimeConfig({ NODE_ENV: "production" }),
    /SESSION_SECRET wajib/
  );
  assert.throws(
    () => resolveRuntimeConfig({ NODE_ENV: "production", SESSION_SECRET: "pendek" }),
    /minimal 32/
  );
  assert.throws(
    () =>
      resolveRuntimeConfig({
        NODE_ENV: "production",
        SESSION_SECRET: "ganti-dengan-secret-acak-minimal-32-karakter",
      }),
    /placeholder/
  );
  assert.ok(isPlaceholderSecret("replace-with-a-random-secret-at-least-32-bytes-long"));
  assert.ok(!isPlaceholderSecret(STRONG_SECRET));
});

test("config: production memaksa cookie secure + trust proxy", () => {
  const config = resolveRuntimeConfig({
    NODE_ENV: "production",
    SESSION_SECRET: STRONG_SECRET,
  });
  assert.equal(config.isProduction, true);
  assert.equal(config.cookieSecure, true);
  assert.equal(config.trustProxy, 1);
  assert.throws(
    () =>
      resolveRuntimeConfig({
        NODE_ENV: "production",
        SESSION_SECRET: STRONG_SECRET,
        SESSION_COOKIE_SECURE: "false",
      }),
    /tidak diizinkan di production/
  );
});

test("config: NODE_ENV kosong + sinyal production tidak diam-diam lokal", () => {
  const config = resolveRuntimeConfig({
    FRONTEND_ORIGIN: "https://rent-go.example.com",
    SESSION_SECRET: STRONG_SECRET,
  });
  assert.equal(config.isProduction, true);
  assert.equal(config.inferredProduction, true);
  assert.equal(config.cookieSecure, true);
  assert.ok(config.warnings.some((w) => w.includes("NODE_ENV tidak diatur")));
  // Placeholder tetap ditolak walau NODE_ENV lupa diatur.
  assert.throws(
    () =>
      resolveRuntimeConfig({
        DATABASE_URL: "postgresql://u:p@db.example.com:5432/postgres",
        SESSION_SECRET: "ganti-dengan-secret-acak-minimal-32-karakter",
      }),
    /placeholder/
  );
});

test("config: development lokal tetap jalan dengan fallback + peringatan", () => {
  const config = resolveRuntimeConfig({ NODE_ENV: "development" });
  assert.equal(config.isProduction, false);
  assert.equal(config.cookieSecure, false);
  assert.equal(config.trustProxy, false);
  assert.ok(config.sessionSecret.length >= 32);
  assert.ok(config.warnings.length >= 1);
  assert.throws(() => resolveRuntimeConfig({ NODE_ENV: "prod" }), /tidak dikenal/);
});

test("ssl: remote bawaan verify (rejectUnauthorized), lokal tanpa SSL", () => {
  const remote = resolveDbSsl(
    {},
    "postgresql://u:p@aws-0.pooler.supabase.com:5432/postgres?sslmode=verify-full",
    { isProduction: true }
  );
  assert.equal(remote.ssl.rejectUnauthorized, true);
  const local = resolveDbSsl({}, "postgresql://u:p@localhost:5432/rentgo", {
    isProduction: false,
  });
  assert.equal(local.ssl, false);
  assert.equal(parseSslMode("postgres://u:p@h/db?sslmode=no-verify"), "no-verify");
});

test("ssl: CA dari env dipakai untuk verifikasi", () => {
  const pem = "-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----";
  const { ssl } = resolveDbSsl(
    { DB_CA_CERT: pem },
    "postgresql://u:p@db.example.com:5432/postgres?sslmode=verify-full",
    { isProduction: true }
  );
  assert.equal(ssl.rejectUnauthorized, true);
  assert.match(ssl.ca, /BEGIN CERTIFICATE/);
  assert.ok(!ssl.ca.includes("\\n"));
});

test("ssl: no-verify ditolak di production kecuali opt-in eksplisit", () => {
  const url = "postgresql://u:p@db.example.com:5432/postgres?sslmode=no-verify";
  assert.throws(() => resolveDbSsl({}, url, { isProduction: true }), /no-verify tidak diizinkan/);
  const fallback = resolveDbSsl({ DB_SSL_ALLOW_NO_VERIFY: "true" }, url, {
    isProduction: true,
  });
  assert.equal(fallback.ssl.rejectUnauthorized, false);
  assert.ok(fallback.warnings.some((w) => w.includes("TANPA verifikasi")));
  const dev = resolveDbSsl({}, url, { isProduction: false });
  assert.equal(dev.ssl.rejectUnauthorized, false);
  assert.throws(
    () => resolveDbSsl({ DB_SSL: "false" }, url.replace("no-verify", "verify-full"), { isProduction: true }),
    /SSL database dimatikan/
  );
});

test("token: hanya hash yang cocok, token salah ditolak", () => {
  const token = createToken();
  assert.equal(token.length, 64);
  const stored = hashToken(token);
  assert.notEqual(stored, token);
  assert.ok(tokenHashMatches(stored, token));
  assert.ok(!tokenHashMatches(stored, createToken()));
  assert.ok(!tokenHashMatches(stored, ""));
  assert.ok(!tokenHashMatches(null, token));
});

test("provision: validasi email/password admin", () => {
  assert.deepEqual(
    validateProvisionInput({ email: " Admin@Contoh.id ", password: "kuat-sekali-123" }),
    { email: "admin@contoh.id", password: "kuat-sekali-123", nama: "Admin" }
  );
  // Akun bawaan admin/admin tidak boleh diubah provisioning.
  assert.throws(
    () => validateProvisionInput({ email: "admin", password: "kuat-sekali-123" }),
    /tidak boleh "admin"/
  );
  assert.throws(
    () => validateProvisionInput({ email: " Admin ", password: "kuat-sekali-123" }),
    /tidak boleh "admin"/
  );
  assert.throws(
    () => validateProvisionInput({ email: "bukan-email", password: "kuat-sekali-123" }),
    /ADMIN_EMAIL/
  );
  assert.throws(
    () => validateProvisionInput({ email: "a@b.id", password: "admin" }),
    /minimal 12/
  );
  assert.throws(
    () => validateProvisionInput({ email: "a@b.id", password: "changeme1234" }),
    /terlalu umum/
  );
});

test("mailer: tanpa SMTP di development, tautan masuk log (fallback)", async () => {
  process.env.NODE_ENV = "test";
  delete process.env.SMTP_HOST;
  delete process.env.MAIL_FROM;
  const { sendActionEmail, smtpConfigured } = await import("../lib/mailer.js");
  assert.equal(smtpConfigured(process.env), false);
  const lines = [];
  const original = console.log;
  console.log = (...args) => lines.push(args.join(" "));
  try {
    const result = await sendActionEmail({
      to: "user@contoh.id",
      subject: "Uji",
      intro: "Halo",
      actionLabel: "Klik",
      url: "http://localhost:5173/?verifyToken=abc",
    });
    assert.deepEqual(result, { delivered: false, via: "log" });
  } finally {
    console.log = original;
  }
  assert.ok(lines.join("\n").includes("verifyToken=abc"));
});

test("mailer: Brevo HTTPS API dipakai bila BREVO_API_KEY terisi", async () => {
  process.env.NODE_ENV = "test";
  process.env.BREVO_API_KEY = "kunci-uji-bukan-asli";
  process.env.MAIL_FROM = "Rent-Go <no-reply@contoh.id>";
  delete process.env.SMTP_HOST;
  const { sendActionEmail, brevoConfigured, parseMailFrom } = await import("../lib/mailer.js");
  assert.equal(brevoConfigured(process.env), true);
  assert.deepEqual(parseMailFrom("Rent-Go <no-reply@contoh.id>"), {
    name: "Rent-Go",
    email: "no-reply@contoh.id",
  });
  assert.deepEqual(parseMailFrom("no-reply@contoh.id"), { email: "no-reply@contoh.id" });

  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 201, text: async () => "{}" };
  };
  try {
    const result = await sendActionEmail({
      to: "user@contoh.id",
      subject: "Verifikasi",
      intro: "Halo",
      actionLabel: "Klik",
      url: "https://contoh.id/?verifyToken=abc",
    });
    assert.deepEqual(result, { delivered: true, via: "brevo" });
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.BREVO_API_KEY;
    delete process.env.MAIL_FROM;
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(calls[0].options.headers["api-key"], "kunci-uji-bukan-asli");
  const body = JSON.parse(calls[0].options.body);
  assert.deepEqual(body.sender, { name: "Rent-Go", email: "no-reply@contoh.id" });
  assert.deepEqual(body.to, [{ email: "user@contoh.id" }]);
  assert.ok(body.htmlContent.includes("verifyToken=abc"));
  assert.ok(body.textContent.includes("verifyToken=abc"));
});

test("mailer: error Brevo tidak melempar dan tidak membocorkan key", async () => {
  process.env.NODE_ENV = "test";
  process.env.BREVO_API_KEY = "kunci-rahasia-uji";
  process.env.MAIL_FROM = "no-reply@contoh.id";
  const { sendActionEmail } = await import("../lib/mailer.js");
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const lines = [];
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    text: async () => '{"message":"Key not found"}',
  });
  console.error = (...args) => lines.push(args.join(" "));
  try {
    const result = await sendActionEmail({
      to: "user@contoh.id",
      subject: "Uji",
      intro: "Halo",
      actionLabel: "Klik",
      url: "https://contoh.id/?resetToken=xyz",
    });
    assert.deepEqual(result, { delivered: false, via: "brevo-error" });
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
    delete process.env.BREVO_API_KEY;
    delete process.env.MAIL_FROM;
  }
  assert.ok(lines.join("\n").includes("401"));
  assert.ok(!lines.join("\n").includes("kunci-rahasia-uji"));
});

test("migrasi 1802: menetralkan must_change_password, rollback hanya admin bawaan", async () => {
  const { up, down } = await import(
    "../migrations/1802000000000_batalkan-wajib-ganti-password-admin.js"
  );
  const capture = (fn) => {
    const sql = [];
    fn({ sql: (statement) => sql.push(statement) });
    return sql.join("\n");
  };
  const upSql = capture(up);
  assert.match(upSql, /SET must_change_password = false/);
  assert.match(upSql, /WHERE must_change_password = true/);
  assert.doesNotMatch(upSql, /password_hash\s*=|account_status\s*=/);
  const downSql = capture(down);
  assert.match(downSql, /SET must_change_password = true/);
  assert.match(downSql, /LOWER\(email\) = 'admin'/);
  assert.match(downSql, /password_hash = '\$2b\$10\$/);
});
