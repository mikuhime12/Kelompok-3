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
  const c = new Client();
  const e = email();
  assert.equal((await c.req("POST", "/api/register", { json: { nama: "Penguji", email: e, password: "rahasia-123" } })).status, 201);
  const login = await c.req("POST", "/api/login", { json: { email: e, password: "rahasia-123" } });
  assert.equal(login.status, 200);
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

  const conflict = await c.req("POST", "/api/bookings", { json: bookingBody(pickup, ret, "081299998888"), headers: { "Idempotency-Key": key } });
  assert.equal(conflict.status, 409);

  const mine = await c.req("GET", "/api/bookings/mine");
  assert.ok(mine.body.data.some((b) => b.id === booking.id));

  const guest = new Client();
  assert.equal((await guest.req("GET", `/api/bookings/${booking.id}`, { headers: { "x-booking-token": booking.accessToken } })).status, 200);
  assert.equal((await guest.req("GET", `/api/bookings/${booking.id}`, { headers: { "x-booking-token": "salah" } })).status, 404);
  assert.equal((await guest.req("GET", `/api/bookings/${booking.id}`)).status, 404);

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
