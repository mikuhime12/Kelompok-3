// Tes integrasi: menjalankan Express asli terhadap PostgreSQL sungguhan.
// Syarat: database sudah dimigrasi + di-seed. Jalankan:
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/rentgo_test npm test
// Tanpa TEST_DATABASE_URL, seluruh tes di file ini dilewati.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";

const DB_URL = process.env.TEST_DATABASE_URL;
const skip = DB_URL ? false : "TEST_DATABASE_URL belum diatur";

let server;
let base;
let pool;

before(async () => {
  if (!DB_URL) return;
  process.env.DATABASE_URL = DB_URL;
  process.env.NODE_ENV = "test";
  // Token verifikasi/reset dikembalikan di respons khusus test lokal.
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

// ---- helper ----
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
    try { body = await res.json(); } catch { /* 204 / bukan JSON */ }
    return { status: res.status, body };
  }
}

const wib = (daysAhead, hour = "09:00") =>
  `${new Date(Date.now() + daysAhead * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10)}T${hour}`;

const email = () => `t${Date.now()}${Math.floor(Math.random() * 1e4)}@test.local`;

async function newClientUser() {
  // Tes integrasi membuat banyak akun dari IP yang sama; reset limiter
  // in-memory antar-pembuatan user (perilaku limiter diuji terpisah).
  const { loginLimiter, registerLimiter } = await import("../lib/rateLimit.js");
  loginLimiter.reset();
  registerLimiter.reset();
  const c = new Client();
  const e = email();
  const registered = await c.req("POST", "/api/register", { json: { nama: "Penguji", email: e, password: "rahasia-123" } });
  assert.equal(registered.status, 201);
  assert.equal(registered.body.user.emailVerified, false);
  // Pendaftar baru belum bisa login sebelum verifikasi email.
  assert.equal((await c.req("POST", "/api/login", { json: { email: e, password: "rahasia-123" } })).status, 403);
  assert.equal(
    (await c.req("POST", "/api/verify-email", { json: { token: registered.body.devVerificationToken } })).status,
    200
  );
  const login = await c.req("POST", "/api/login", { json: { email: e, password: "rahasia-123" } });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.emailVerified, true);
  return { c, email: e, user: login.body.user };
}

const bookingBody = (pickup, ret, phone = "081234567890") => ({
  vehicleId: "toyota-avanza",
  cityId: "jakarta",
  rentalType: "self",
  pickupAt: pickup,
  returnAt: ret,
  customer: { name: "Penguji", phone },
});

// ---- tes ----
test("backend dan database aktif", { skip }, async () => {
  const res = await fetch(base + "/");
  assert.equal(res.status, 200);
});

test("auth: validasi, akses terlindungi, dan role", { skip }, async () => {
  const anon = new Client();
  assert.equal((await anon.req("POST", "/api/login", { json: {} })).status, 400);
  assert.equal((await anon.req("POST", "/api/login", { json: { email: "x@y.z", password: "salah" } })).status, 401);
  assert.equal((await anon.req("GET", "/api/bookings/mine")).status, 401);
  assert.equal((await anon.req("GET", "/api/admin/dashboard")).status, 401);

  const { c, user } = await newClientUser();
  assert.equal(user.role, "client");
  assert.equal((await c.req("GET", "/api/me")).body.user.email, user.email);
  assert.equal((await c.req("GET", "/api/admin/dashboard")).status, 403);
  assert.equal((await c.req("POST", "/api/admin/vehicles", { json: {} })).status, 403);

  const dup = await anon.req("POST", "/api/register", { json: { nama: "X", email: user.email, password: "rahasia-123" } });
  assert.equal(dup.status, 409);

  assert.equal((await c.req("POST", "/api/logout")).status, 204);
  assert.equal((await c.req("GET", "/api/me")).status, 401);
});

test("booking: quote, idempotency, riwayat akun, akses token, dan pembatalan", { skip }, async () => {
  const { c } = await newClientUser();
  const pickup = wib(40);
  const ret = wib(42);

  const quote = await c.req("POST", "/api/bookings/quote", { json: bookingBody(pickup, ret) });
  assert.equal(quote.status, 200);
  assert.equal(quote.body.data.available, true);
  assert.equal(quote.body.data.priceBreakdown.total, 900000);

  const invalid = await c.req("POST", "/api/bookings/quote", { json: bookingBody(ret, pickup) });
  assert.equal(invalid.status, 422);

  const key = `test-${Date.now()}`;
  const created = await c.req("POST", "/api/bookings", { json: bookingBody(pickup, ret), headers: { "Idempotency-Key": key } });
  assert.equal(created.status, 201);
  const booking = created.body.data;
  assert.equal(booking.status, "pending_confirmation");
  assert.ok(booking.accessToken);

  const replay = await c.req("POST", "/api/bookings", { json: bookingBody(pickup, ret), headers: { "Idempotency-Key": key } });
  assert.equal(replay.status, 201);
  assert.equal(replay.body.data.id, booking.id);
  // Replay tidak mengembalikan kode akses; DB hanya menyimpan hash-nya.
  assert.equal(replay.body.data.accessToken, undefined);
  const { createHash } = await import("node:crypto");
  const stored = await pool.query("SELECT access_token_hash FROM bookings WHERE id = $1", [booking.id]);
  assert.notEqual(stored.rows[0].access_token_hash, booking.accessToken);
  assert.equal(
    stored.rows[0].access_token_hash,
    createHash("sha256").update(booking.accessToken).digest("hex")
  );
  // Idempotency-Key terlalu pendek ditolak.
  assert.equal(
    (await c.req("POST", "/api/bookings", { json: bookingBody(pickup, ret), headers: { "Idempotency-Key": "pendek" } })).status,
    422
  );

  const conflict = await c.req("POST", "/api/bookings", { json: bookingBody(pickup, ret, "081299998888"), headers: { "Idempotency-Key": key } });
  assert.equal(conflict.status, 409);

  const mine = await c.req("GET", "/api/bookings/mine");
  assert.ok(mine.body.data.some((b) => b.id === booking.id));

  const guest = new Client();
  assert.equal((await guest.req("GET", `/api/bookings/${booking.id}`, { headers: { "x-booking-token": booking.accessToken } })).status, 200);
  assert.equal((await guest.req("GET", `/api/bookings/${booking.id}`, { headers: { "x-booking-token": "salah" } })).status, 404);
  assert.equal((await guest.req("GET", `/api/bookings/${booking.id}`)).status, 404);
  // Token via query string tidak lagi diterima (bocor ke log).
  assert.equal(
    (await guest.req("GET", `/api/bookings/${booking.id}?token=${booking.accessToken}`)).status,
    404
  );

  const cancelled = await c.req("POST", `/api/bookings/${booking.id}/cancel`, { json: { reason: "tes" } });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.data.status, "cancelled");
  assert.equal((await c.req("POST", `/api/bookings/${booking.id}/cancel`, { json: {} })).status, 409);
});

test("transaksi: stok habis menolak booking berikutnya (tanpa double booking)", { skip }, async () => {
  const c = new Client();
  const pickup = wib(120);
  const ret = wib(121);
  const { rows } = await pool.query(
    "SELECT stock FROM vehicle_locations vl JOIN vehicles v ON v.id = vl.vehicle_id WHERE v.slug = 'toyota-avanza' AND vl.location_id = 'jakarta'"
  );
  const stock = rows[0].stock;
  const made = [];
  try {
    for (let i = 0; i < stock; i++) {
      const r = await c.req("POST", "/api/bookings", { json: bookingBody(pickup, ret) });
      assert.equal(r.status, 201);
      made.push(r.body.data);
    }
    const over = await c.req("POST", "/api/bookings", { json: bookingBody(pickup, ret) });
    assert.equal(over.status, 409);
    assert.equal(over.body.error.code, "VEHICLE_UNAVAILABLE");

    const search = await c.req("GET", `/api/vehicles?cityId=jakarta&pickupAt=${pickup}&returnAt=${ret}&limit=100`);
    assert.ok(!search.body.data.some((v) => v.id === "toyota-avanza"));
  } finally {
    for (const b of made) {
      await c.req("POST", `/api/bookings/${b.id}/cancel`, { json: {}, headers: { "x-booking-token": b.accessToken } });
    }
  }
});

test("admin: ubah status booking dan CRUD kendaraan", { skip }, async () => {
  const { c, user } = await newClientUser();
  await pool.query("UPDATE daftar_akun SET role = 'admin' WHERE id = $1", [user.id]);

  const slug = `tes-${Date.now()}`;
  try {
    const made = await c.req("POST", "/api/admin/vehicles", {
      json: { id: slug, name: "Kendaraan Uji", category: "Mobil", type: "car", price: 123000, stocks: [{ locationId: "jakarta", stock: 1 }] },
    });
    assert.equal(made.status, 201);
    assert.equal((await c.req("POST", "/api/admin/vehicles", { json: { id: slug, name: "Dup", category: "Mobil", type: "car", price: 123000 } })).status, 409);
    assert.equal((await c.req("PATCH", `/api/admin/vehicles/${slug}`, { json: { price: 150000 } })).body.data.price, 150000);
    assert.equal((await c.req("PATCH", `/api/admin/vehicles/${slug}`, { json: { image: "javascript:alert(1)" } })).status, 422);

    const b = await c.req("POST", "/api/bookings", {
      json: { ...bookingBody(wib(200), wib(201)), vehicleId: slug },
    });
    assert.equal(b.status, 201);
    const id = b.body.data.id;
    assert.equal((await c.req("PATCH", `/api/admin/bookings/${id}/status`, { json: { status: "completed" } })).status, 409);
    assert.equal((await c.req("PATCH", `/api/admin/bookings/${id}/status`, { json: { status: "confirmed" } })).status, 200);
    assert.equal((await c.req("PATCH", `/api/admin/bookings/${id}/status`, { json: { status: "rejected" } })).status, 409);
    assert.equal((await c.req("PATCH", `/api/admin/bookings/${id}/status`, { json: { status: "cancelled" } })).status, 200);

    assert.equal((await c.req("DELETE", `/api/admin/vehicles/${slug}`)).status, 204);
    assert.equal((await c.req("GET", `/api/vehicles/${slug}`)).status, 404);
  } finally {
    await pool.query("DELETE FROM bookings WHERE vehicle_id IN (SELECT id FROM vehicles WHERE slug = $1)", [slug]);
    await pool.query("DELETE FROM vehicles WHERE slug = $1", [slug]);
  }
});

test("admin: izin role, status akun, pembayaran, dan laporan", { skip }, async () => {
  const admin = await newClientUser();
  await pool.query("UPDATE daftar_akun SET role = 'admin' WHERE id = $1", [admin.user.id]);
  // Pengguna lain dibuat langsung di DB (menyalin hash password) agar tidak
  // menabrak batas registrasi 5/jam per IP.
  const cloneUser = async (role) => {
    const e = email();
    const { rows } = await pool.query(
      `INSERT INTO daftar_akun (nama, email, password_hash, role, email_verified_at)
       SELECT 'Penguji', $1, password_hash, $2, now() FROM daftar_akun WHERE id = $3
       RETURNING id, nama, email, role`,
      [e, role, admin.user.id]
    );
    const c = new Client();
    assert.equal(
      (await c.req("POST", "/api/login", { json: { email: e, password: "rahasia-123" } })).status,
      200
    );
    return { c, email: e, user: rows[0] };
  };
  const client = await cloneUser("client");

  // Akun admin bawaan dari migrasi: email "admin", password "admin".
  // Simulasikan DB lama yang sempat ditandai must_change_password=true
  // (migrasi 1800): penanda itu tidak boleh memblokir apa pun lagi.
  await pool.query(
    "UPDATE daftar_akun SET must_change_password = true WHERE LOWER(email) = 'admin'"
  );
  const bawaan = new Client();
  const loginBawaan = await bawaan.req("POST", "/api/login", {
    json: { email: "admin", password: "admin" },
  });
  assert.equal(loginBawaan.status, 200);
  assert.equal(loginBawaan.body.user.role, "admin");
  // Akun lama terverifikasi (grandfather) dan login admin/admin tetap
  // jalan apa adanya tanpa penanda/pemaksaan ganti password.
  assert.equal(loginBawaan.body.user.emailVerified, true);
  assert.equal("mustChangePassword" in loginBawaan.body.user, false);
  assert.equal("passwordChangeRequired" in loginBawaan.body.user, false);
  assert.equal((await bawaan.req("GET", "/api/admin/dashboard")).status, 200);
  assert.equal((await bawaan.req("GET", "/api/me")).status, 200);
  await pool.query(
    "UPDATE daftar_akun SET must_change_password = false WHERE LOWER(email) = 'admin'"
  );

  // Role hanya admin & client: client tanpa izin tidak bisa masuk admin.
  const perms = await client.c.req("GET", "/api/admin/me/permissions");
  assert.equal(perms.status, 200);
  assert.equal(perms.body.data.permissions.length, 0);
  assert.equal((await client.c.req("GET", "/api/admin/dashboard")).status, 403);
  assert.equal((await client.c.req("GET", "/api/admin/users")).status, 403);
  assert.equal((await client.c.req("GET", "/api/admin/roles")).status, 403);
  // Role perental sudah dihapus: mengubah pengguna ke perental ditolak.
  assert.equal(
    (await admin.c.req("PATCH", `/api/admin/users/${client.user.id}/role`, { json: { role: "perental" } })).status,
    400
  );

  // Dashboard membawa ringkasan, grafik 6 bulan, dan aktivitas terbaru.
  const dash = await admin.c.req("GET", "/api/admin/dashboard");
  assert.equal(dash.status, 200);
  assert.equal(dash.body.data.monthlyStatistics.length, 6);
  assert.ok(Array.isArray(dash.body.data.recentActivity));
  assert.ok("paidRevenue" in dash.body.data.totals);

  // Detail pengguna + status akun: suspended tidak bisa login, aktif lagi bisa.
  const detail = await admin.c.req("GET", `/api/admin/users/${client.user.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.account_status, "active");
  assert.equal(
    (await admin.c.req("PATCH", `/api/admin/users/${client.user.id}/status`, { json: { status: "suspended" } })).status,
    200
  );
  assert.equal((await client.c.req("GET", "/api/me")).status, 403);
  const relogin = new Client();
  assert.equal(
    (await relogin.req("POST", "/api/login", { json: { email: client.email, password: "rahasia-123" } })).status,
    403
  );
  assert.equal(
    (await admin.c.req("PATCH", `/api/admin/users/${client.user.id}/status`, { json: { status: "active" } })).status,
    200
  );
  // Admin tidak dapat menonaktifkan akun sendiri.
  assert.equal(
    (await admin.c.req("PATCH", `/api/admin/users/${admin.user.id}/status`, { json: { status: "suspended" } })).status,
    409
  );

  // Sesi client hancur saat akun dinonaktifkan; login ulang setelah aktif lagi.
  assert.equal(
    (await client.c.req("POST", "/api/login", { json: { email: client.email, password: "rahasia-123" } })).status,
    200
  );

  // Role & izin: beri client dashboard.view, lalu cabut lagi.
  try {
    const put = await admin.c.req("PUT", "/api/admin/roles", {
      json: { roles: { client: ["dashboard.view"] } },
    });
    assert.equal(put.status, 200);
    assert.deepEqual(put.body.data.roles.client, ["dashboard.view"]);
    assert.equal(put.body.data.roles.admin.length, put.body.data.permissions.length);
    assert.equal((await client.c.req("GET", "/api/admin/dashboard")).status, 200);
  } finally {
    await admin.c.req("PUT", "/api/admin/roles", { json: { roles: { client: [] } } });
  }
  assert.equal((await client.c.req("GET", "/api/admin/dashboard")).status, 403);

  // Pembayaran + laporan transaksi.
  const b = await client.c.req("POST", "/api/bookings", { json: bookingBody(wib(210), wib(212)) });
  assert.equal(b.status, 201);
  const bookingId = b.body.data.id;
  try {
    const pay = await admin.c.req("PATCH", `/api/admin/bookings/${bookingId}/payment`, {
      json: { paymentStatus: "paid", paymentMethod: "QRIS", reference: "QRIS-INTEGRATION" },
    });
    assert.equal(pay.status, 200);
    assert.equal(pay.body.data.payment_status, "paid");
    assert.equal(
      (await admin.c.req("PATCH", `/api/admin/bookings/${bookingId}/payment`, { json: { paymentStatus: "aneh" } })).status,
      422
    );
    const one = await admin.c.req("GET", `/api/admin/bookings/${bookingId}`);
    assert.equal(one.body.data.payment_method, "QRIS");
    const report = await admin.c.req("GET", "/api/admin/reports/transactions?paymentStatus=paid");
    assert.equal(report.status, 200);
    assert.ok(report.body.data.rows.some((row) => row.id === bookingId));
    assert.ok(report.body.data.summary.paid >= one.body.data.total);
    // Client tanpa izin reports.export tidak bisa mengambil laporan.
    assert.equal((await client.c.req("GET", "/api/admin/reports/transactions")).status, 403);
  } finally {
    await pool.query("DELETE FROM payments WHERE booking_id = $1", [bookingId]);
    await pool.query("DELETE FROM bookings WHERE id = $1", [bookingId]);
  }
});

test("peta terpadu semua hub memakai tile OpenStreetMap gratis", { skip }, async () => {
  const c = new Client();
  const res = await c.req("GET", "/api/locations/map");
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.data.hubs));
  assert.ok(res.body.data.hubs.length >= 5);
  for (const hub of res.body.data.hubs) {
    assert.equal(typeof hub.latitude, "number");
    assert.equal(typeof hub.longitude, "number");
    assert.equal(typeof hub.vehicleCount, "number");
  }
  assert.match(res.body.data.map.tileUrl, /tile\.openstreetmap\.org/);
  assert.ok(Array.isArray(res.body.data.map.bounds));
});

test("auth: verifikasi email, kirim ulang, ganti dan reset password", { skip }, async () => {
  const { loginLimiter, registerLimiter, emailActionLimiter, tokenLimiter } =
    await import("../lib/rateLimit.js");
  for (const limiter of [loginLimiter, registerLimiter, emailActionLimiter, tokenLimiter]) {
    limiter.reset();
  }

  const c = new Client();
  const e = email();
  const registered = await c.req("POST", "/api/register", {
    json: { nama: "Verifikasi", email: e, password: "rahasia-123" },
  });
  assert.equal(registered.status, 201);
  assert.equal(registered.body.user.emailVerified, false);

  // Belum terverifikasi: login ditolak dengan kode khusus.
  const blocked = await c.req("POST", "/api/login", { json: { email: e, password: "rahasia-123" } });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, "EMAIL_NOT_VERIFIED");

  // Token salah ditolak; kirim ulang generik + token baru (token lama hangus).
  assert.equal((await c.req("POST", "/api/verify-email", { json: { token: "salah" } })).status, 400);
  const resent = await c.req("POST", "/api/resend-verification", { json: { email: e } });
  assert.equal(resent.status, 200);
  assert.ok(resent.body.devVerificationToken);
  assert.equal(
    (await c.req("POST", "/api/verify-email", { json: { token: registered.body.devVerificationToken } })).status,
    400
  );
  assert.equal(
    (await c.req("POST", "/api/verify-email", { json: { token: resent.body.devVerificationToken } })).status,
    200
  );
  // Token sekali pakai.
  assert.equal(
    (await c.req("POST", "/api/verify-email", { json: { token: resent.body.devVerificationToken } })).status,
    400
  );
  // Kirim ulang untuk email tak dikenal tetap 200 generik (anti-enumerasi).
  assert.equal(
    (await c.req("POST", "/api/resend-verification", { json: { email: "tidak-ada@test.local" } })).status,
    200
  );

  assert.equal((await c.req("POST", "/api/login", { json: { email: e, password: "rahasia-123" } })).status, 200);

  // Ganti password: password lama salah, password sama, lalu berhasil.
  assert.equal(
    (await c.req("POST", "/api/change-password", { json: { currentPassword: "salah", newPassword: "baru-12345" } })).status,
    401
  );
  assert.equal(
    (await c.req("POST", "/api/change-password", { json: { currentPassword: "rahasia-123", newPassword: "rahasia-123" } })).status,
    400
  );
  const changed = await c.req("POST", "/api/change-password", {
    json: { currentPassword: "rahasia-123", newPassword: "baru-12345" },
  });
  assert.equal(changed.status, 200);
  assert.equal("mustChangePassword" in changed.body.user, false);
  assert.equal((await c.req("GET", "/api/me")).status, 200);

  const relogin = new Client();
  assert.equal((await relogin.req("POST", "/api/login", { json: { email: e, password: "rahasia-123" } })).status, 401);
  assert.equal((await relogin.req("POST", "/api/login", { json: { email: e, password: "baru-12345" } })).status, 200);

  // Reset password via token email: sesi lama mati, password lama mati.
  const forgot = await c.req("POST", "/api/forgot-password", { json: { email: e } });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.body.devResetToken);
  assert.equal(
    (await c.req("POST", "/api/forgot-password", { json: { email: "tidak-ada@test.local" } })).status,
    200
  );
  assert.equal(
    (await c.req("POST", "/api/reset-password", { json: { token: forgot.body.devResetToken, newPassword: "reset-12345" } })).status,
    200
  );
  assert.equal(
    (await c.req("POST", "/api/reset-password", { json: { token: forgot.body.devResetToken, newPassword: "reset-12345" } })).status,
    400
  );
  assert.equal((await c.req("GET", "/api/me")).status, 401);
  assert.equal((await relogin.req("GET", "/api/me")).status, 401);
  const afterReset = new Client();
  assert.equal((await afterReset.req("POST", "/api/login", { json: { email: e, password: "baru-12345" } })).status, 401);
  assert.equal((await afterReset.req("POST", "/api/login", { json: { email: e, password: "reset-12345" } })).status, 200);
});

test("booking: akun suspended tidak bisa membuat booking terikat akun", { skip }, async () => {
  const { loginLimiter, registerLimiter } = await import("../lib/rateLimit.js");
  loginLimiter.reset();
  registerLimiter.reset();
  const { c, user } = await newClientUser();
  await pool.query("UPDATE daftar_akun SET account_status = 'suspended' WHERE id = $1", [user.id]);
  try {
    const res = await c.req("POST", "/api/bookings", { json: bookingBody(wib(60), wib(61)) });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "ACCOUNT_SUSPENDED");
  } finally {
    await pool.query("UPDATE daftar_akun SET account_status = 'active' WHERE id = $1", [user.id]);
  }
});

test("admin: admin aktif terakhir tidak bisa di-demote/dinonaktifkan", { skip }, async () => {
  const { loginLimiter, registerLimiter } = await import("../lib/rateLimit.js");
  loginLimiter.reset();
  registerLimiter.reset();
  const { c, user } = await newClientUser();
  await pool.query("UPDATE daftar_akun SET role = 'admin' WHERE id = $1", [user.id]);

  // Nonaktifkan sementara semua admin aktif lain agar user ini satu-satunya.
  const others = await pool.query(
    `UPDATE daftar_akun SET account_status = 'suspended'
      WHERE role = 'admin' AND account_status = 'active' AND id <> $1
      RETURNING id`,
    [user.id]
  );
  try {
    const demote = await c.req("PATCH", `/api/admin/users/${user.id}/role`, { json: { role: "client" } });
    assert.equal(demote.status, 409);
    assert.equal(demote.body.error.code, "LAST_ADMIN");
    const suspend = await c.req("PATCH", `/api/admin/users/${user.id}/status`, { json: { status: "suspended" } });
    assert.equal(suspend.status, 409);
  } finally {
    if (others.rows.length) {
      await pool.query(
        "UPDATE daftar_akun SET account_status = 'active' WHERE id = ANY($1::int[])",
        [others.rows.map((r) => r.id)]
      );
    }
    await pool.query("UPDATE daftar_akun SET role = 'client' WHERE id = $1", [user.id]);
  }
});

test("provision-admin: membuat admin tambahan tanpa mengubah admin bawaan", { skip }, async () => {
  const { loginLimiter } = await import("../lib/rateLimit.js");
  loginLimiter.reset();
  const { provisionAdmin } = await import("../lib/provisionAdmin.js");
  const adminEmail = email();
  const { account, created } = await provisionAdmin(pool, {
    email: adminEmail,
    password: "password-provision-kuat-123",
    nama: "Admin Provision",
  });
  try {
    assert.equal(created, true);
    assert.equal(account.role, "admin");
    const c = new Client();
    const login = await c.req("POST", "/api/login", {
      json: { email: adminEmail, password: "password-provision-kuat-123" },
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.emailVerified, true);
    assert.equal("mustChangePassword" in login.body.user, false);
    assert.equal((await c.req("GET", "/api/admin/dashboard")).status, 200);
    await assert.rejects(
      provisionAdmin(pool, { email: email(), password: "admin" }),
      /minimal 12/
    );
    // Provisioning tidak boleh mengubah akun bawaan sama sekali.
    await assert.rejects(
      provisionAdmin(pool, { email: "admin", password: "password-provision-kuat-123" }),
      /tidak boleh "admin"/
    );
    const bawaan = new Client();
    const loginBawaan = await bawaan.req("POST", "/api/login", {
      json: { email: "admin", password: "admin" },
    });
    assert.equal(loginBawaan.status, 200);
    assert.equal(loginBawaan.body.user.role, "admin");
    assert.equal((await bawaan.req("GET", "/api/admin/dashboard")).status, 200);
  } finally {
    await pool.query("DELETE FROM daftar_akun WHERE id = $1", [account.id]);
  }
});
