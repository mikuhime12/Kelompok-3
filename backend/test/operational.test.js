// Tes #48: operasional backend — logging/redaksi, Sentry no-op, storage
// (placeholder/timeout/EXIF/orphan), validasi tidak diam-diam, health,
// CORS 403, security headers, audit log admin, graceful shutdown.
// Bagian integrasi butuh TEST_DATABASE_URL seperti integration.test.js.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { redact } from "../lib/logger.js";
import { captureException, parseSentryDsn, sentryEnabled } from "../lib/sentry.js";
import {
  deleteVehiclePhotoByUrl,
  storageConfig,
  stripImageMetadata,
} from "../lib/storage.js";
import { escapeLike, parseBookingCore } from "../lib/validation.js";
import { createShutdownHandler } from "../lib/gracefulShutdown.js";
import {
  adminLimiter,
  catalogLimiter,
  quoteLimiter,
  uploadLimiter,
} from "../lib/rateLimit.js";

// ---------- unit ----------
test("logger redact: secret tidak bocor", () => {
  const out = redact({
    password: "rahasia",
    nested: { token: "abc", ok: "terlihat" },
    url: "postgres://user:pass@host:5432/db",
    authorization: "Bearer xyz",
  });
  assert.equal(out.password, "[REDACTED]");
  assert.equal(out.nested.token, "[REDACTED]");
  assert.equal(out.nested.ok, "terlihat");
  assert.equal(out.url, "postgres://[REDACTED]@host:5432/db");
  assert.equal(out.authorization, "[REDACTED]");
});

test("sentry: DSN kosong/tidak valid = no-op, DSN sah mengirim envelope", async () => {
  assert.equal(parseSentryDsn(""), null);
  assert.equal(parseSentryDsn("bukan-url"), null);
  assert.equal(sentryEnabled({}), false);
  assert.equal(captureException(new Error("x"), {}, { env: {} }), false);

  let sent = null;
  const ok = captureException(new Error("ledakan"), { path: "/api/x" }, {
    env: { SENTRY_DSN: "https://abc123@o0.ingest.sentry.io/42", NODE_ENV: "test" },
    fetchImpl: async (url, options) => {
      sent = { url, options };
      return { ok: true };
    },
  });
  assert.equal(ok, true);
  await new Promise((r) => setImmediate(r));
  assert.match(sent.url, /\/api\/42\/envelope\/$/);
  assert.match(sent.options.body, /ledakan/);
  assert.ok(sent.options.signal, "pengiriman Sentry memakai timeout signal");
});

test("storage: placeholder env dianggap belum terkonfigurasi", () => {
  assert.equal(
    storageConfig({
      SUPABASE_URL: "https://[PROJECT-REF].supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "isi-service-role-key",
    }),
    null
  );
  assert.equal(
    storageConfig({ SUPABASE_URL: "http://contoh.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" }),
    null
  );
  assert.ok(
    storageConfig({
      SUPABASE_URL: "https://abc.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "kunci-asli",
    })
  );
});

test("storage: EXIF JPEG/PNG dibuang, data gambar utuh", () => {
  // JPEG minimal: SOI + APP0 + APP1(EXIF) + SOS + data + EOI
  const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x04]), Buffer.from("JF")]);
  const exifPayload = Buffer.from("Exif\0\0GPS-RAHASIA");
  const app1 = Buffer.concat([
    Buffer.from([0xff, 0xe1, 0x00, exifPayload.length + 2]),
    exifPayload,
  ]);
  const sos = Buffer.concat([Buffer.from([0xff, 0xda, 0x00, 0x04]), Buffer.from("ab")]);
  const jpeg = Buffer.concat([
    Buffer.from([0xff, 0xd8]), app0, app1, sos,
    Buffer.from([0x11, 0x22, 0xff, 0xd9]),
  ]);
  const cleanJpeg = stripImageMetadata(jpeg, "image/jpeg");
  assert.ok(!cleanJpeg.includes("GPS-RAHASIA"));
  assert.ok(cleanJpeg.includes("JF"));
  assert.equal(cleanJpeg[0], 0xff);

  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type), data, Buffer.alloc(4)]);
  };
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", Buffer.alloc(13)),
    chunk("eXIf", Buffer.from("GPS-RAHASIA")),
    chunk("tEXt", Buffer.from("komentar")),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  const cleanPng = stripImageMetadata(png, "image/png");
  assert.ok(!cleanPng.includes("GPS-RAHASIA"));
  assert.ok(!cleanPng.includes("komentar"));
  assert.ok(cleanPng.includes("IHDR"));
});

test("storage: hapus orphan hanya URL bucket sendiri", async () => {
  const env = {
    SUPABASE_URL: "https://abc.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "kunci-asli",
    SUPABASE_BUCKET: "vehicle-photos",
  };
  let called = 0;
  const fetchImpl = async () => { called += 1; return { ok: true }; };
  assert.equal(
    await deleteVehiclePhotoByUrl("https://lain.example/foto.jpg", { env, fetchImpl }),
    false
  );
  assert.equal(called, 0);
  assert.equal(
    await deleteVehiclePhotoByUrl(
      "https://abc.supabase.co/storage/v1/object/public/vehicle-photos/vehicles/x.jpg",
      { env, fetchImpl }
    ),
    true
  );
  assert.equal(called, 1);
});

test("validasi: pickupAt terlalu jauh ke masa depan ditolak, escapeLike harfiah", () => {
  const far = new Date(Date.now() + 400 * 86_400_000).toISOString();
  const ret = new Date(Date.now() + 401 * 86_400_000).toISOString();
  const { details } = parseBookingCore({
    vehicleId: "toyota-avanza", cityId: "jakarta", rentalType: "self",
    pickupAt: far, returnAt: ret,
  });
  assert.ok(details.some((d) => d.field === "pickupAt"));
  assert.equal(escapeLike("50%_\\"), "50\\%\\_\\\\");
});

test("rate limiter baru terpasang (quote/katalog/admin/upload)", () => {
  for (const limiter of [quoteLimiter, catalogLimiter, adminLimiter, uploadLimiter]) {
    assert.equal(typeof limiter, "function");
    assert.equal(typeof limiter.reset, "function");
  }
});

test("graceful shutdown: tutup server + pool lalu exit 0", async () => {
  const calls = [];
  const handler = createShutdownHandler({
    server: { close: (cb) => { calls.push("server.close"); cb(); } },
    pool: { end: async () => calls.push("pool.end") },
    timer: setInterval(() => {}, 60_000),
    exit: (code) => calls.push(`exit:${code}`),
  });
  await handler("SIGTERM");
  assert.deepEqual(calls, ["server.close", "pool.end", "exit:0"]);
  await handler("SIGTERM"); // panggilan kedua diabaikan
  assert.equal(calls.length, 3);
});

// ---------- integrasi ----------
const DB_URL = process.env.TEST_DATABASE_URL;
const skip = DB_URL ? false : "TEST_DATABASE_URL belum diatur";
let server;
let base;
let pool;

before(async () => {
  if (!DB_URL) return;
  process.env.DATABASE_URL = DB_URL;
  process.env.NODE_ENV = "test";
  process.env.ALLOW_DEV_AUTH_TOKENS = "true";
  const { default: app } = await import("../app.js");
  ({ default: pool } = await import("../db.js"));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool?.end();
});

class Client {
  constructor() { this.cookie = ""; }
  async req(method, path, { json, headers = {} } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
    });
    const set = res.headers.getSetCookie?.() ?? [];
    if (set.length) this.cookie = set.map((c) => c.split(";")[0]).join("; ");
    let body = null;
    try { body = await res.json(); } catch { /* bukan JSON */ }
    return { status: res.status, body, headers: res.headers };
  }
}

test("health: /healthz dan /readyz bermakna + security headers + no-store", { skip }, async () => {
  const c = new Client();
  const live = await c.req("GET", "/healthz");
  assert.equal(live.status, 200);
  assert.equal(live.body.data.status, "ok");
  const ready = await c.req("GET", "/readyz");
  assert.equal(ready.status, 200);
  assert.equal(ready.body.data.database, "ok");

  const api = await c.req("GET", "/api/locations");
  assert.equal(api.status, 200);
  assert.equal(api.headers.get("x-content-type-options"), "nosniff");
  assert.equal(api.headers.get("x-frame-options"), "DENY");
  assert.equal(api.headers.get("cache-control"), "no-store");
  assert.ok(api.headers.get("x-request-id"));
  assert.equal(api.headers.get("x-powered-by"), null);
});

test("CORS origin tak diizinkan = 403 (bukan 500)", { skip }, async () => {
  const res = await fetch(`${base}/api/locations`, {
    headers: { Origin: "https://jahat.example" },
  });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.error.code, "CORS_ORIGIN_NOT_ALLOWED");
  assert.ok(body.error.requestId);
});

test("admin: filter tak valid 400, kunci izin tak dikenal 422, URL foto http 422, audit tercatat", { skip }, async () => {
  const { loginLimiter, adminLimiter: limiter } = await import("../lib/rateLimit.js");
  loginLimiter.reset();
  limiter.reset();
  const admin = new Client();
  const login = await admin.req("POST", "/api/login", {
    json: { email: "admin", password: "admin" },
  });
  assert.equal(login.status, 200);

  // Filter transaksi salah tidak lagi mengembalikan semua data.
  const badFilter = await admin.req("GET", "/api/admin/bookings?status=ngawur");
  assert.equal(badFilter.status, 400);
  assert.equal(badFilter.body.error.code, "INVALID_FILTER");
  const badDate = await admin.req("GET", "/api/admin/reports/transactions?from=2026-02-31");
  assert.equal(badDate.status, 400);
  const badPage = await admin.req("GET", "/api/admin/users?page=abc");
  assert.equal(badPage.status, 400);

  // Pencarian % harfiah (escape ILIKE): tidak cocok dengan semua pengguna.
  const pct = await admin.req("GET", "/api/admin/users?q=%25");
  assert.equal(pct.status, 200);
  assert.equal(pct.body.meta.total, 0);

  // Kunci izin tak dikenal ditolak, bukan dibuang diam-diam.
  const badRole = await admin.req("PUT", "/api/admin/roles", {
    json: { roles: { client: ["dashboard.view", "izin.ngawur"] } },
  });
  assert.equal(badRole.status, 422);

  // URL foto http ditolak (mixed content).
  const slug = `tes-ops-${Date.now()}`;
  const badPhoto = await admin.req("POST", "/api/admin/vehicles", {
    json: {
      id: slug, name: "Tes Ops", category: "MPV", type: "car",
      price: 300000, image: "http://contoh.example/foto.jpg",
    },
  });
  assert.equal(badPhoto.status, 422);

  // Buat + nonaktifkan kendaraan -> dua baris audit log admin.
  const made = await admin.req("POST", "/api/admin/vehicles", {
    json: {
      id: slug, name: "Tes Ops", category: "MPV", type: "car",
      price: 300000, image: "https://contoh.example/foto.jpg",
    },
  });
  assert.equal(made.status, 201);
  assert.equal((await admin.req("DELETE", `/api/admin/vehicles/${slug}`)).status, 204);
  const { rows } = await pool.query(
    "SELECT action FROM admin_audit_log WHERE entity_type = 'vehicle' AND entity_id = $1 ORDER BY created_at",
    [slug]
  );
  assert.deepEqual(rows.map((r) => r.action), ["vehicle.created", "vehicle.deactivated"]);
  await pool.query("DELETE FROM admin_audit_log WHERE entity_id = $1", [slug]);
  await pool.query("DELETE FROM vehicles WHERE slug = $1", [slug]);
});
