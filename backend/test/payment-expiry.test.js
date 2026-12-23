// Tes #47: state machine pembayaran (unit) + expiry/audit/laporan (integrasi).
// Bagian integrasi butuh TEST_DATABASE_URL (DB termigrasi + seed), sama
// seperti integration.test.js; tanpa itu dilewati.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import {
  checkBookingPaymentGate,
  checkPaymentTransition,
} from "../lib/paymentStatus.js";
import { pendingTtlMinutes } from "../lib/bookingExpiry.js";

// ---------- unit: state machine ----------
test("pembayaran: transisi sah", () => {
  const ok = (bookingStatus, from, to, verified = false) =>
    checkPaymentTransition({ bookingStatus, from, to, verified }).ok;
  assert.ok(ok("pending_confirmation", "unpaid", "paid"));
  assert.ok(ok("confirmed", "unpaid", "paid"));
  assert.ok(ok("completed", "unpaid", "paid")); // pelunasan setelah selesai
  assert.ok(ok("cancelled", "paid", "refunded", true));
  assert.ok(ok("completed", "paid", "refunded", true));
  assert.ok(ok("pending_confirmation", "paid", "unpaid", true)); // koreksi
  assert.ok(ok("confirmed", "paid", "paid", false)); // verifikasi legacy
});

test("pembayaran: transisi tidak sah ditolak", () => {
  const no = (bookingStatus, from, to, verified = false) =>
    !checkPaymentTransition({ bookingStatus, from, to, verified }).ok;
  assert.ok(no("cancelled", "unpaid", "paid")); // paid pada cancelled
  assert.ok(no("rejected", "unpaid", "paid"));
  assert.ok(no("expired", "unpaid", "paid"));
  assert.ok(no("confirmed", "unpaid", "refunded")); // refund tanpa bayar
  assert.ok(no("confirmed", "paid", "refunded", true)); // batalkan dulu
  assert.ok(no("ongoing", "paid", "unpaid", true));
  assert.ok(no("completed", "paid", "unpaid", true)); // completed tak boleh unpaid
  assert.ok(no("cancelled", "paid", "unpaid", true)); // wajib refund
  assert.ok(no("completed", "refunded", "paid", true)); // refunded akhir
  assert.ok(no("confirmed", "paid", "paid", true)); // sudah terverifikasi
  assert.ok(no("confirmed", "unpaid", "unpaid"));
});

test("gate status booking: ongoing/completed wajib lunas", () => {
  assert.equal(checkBookingPaymentGate({ to: "ongoing", paymentStatus: "unpaid" }).ok, false);
  assert.equal(checkBookingPaymentGate({ to: "completed", paymentStatus: "refunded" }).ok, false);
  assert.equal(checkBookingPaymentGate({ to: "completed", paymentStatus: "paid" }).ok, true);
  assert.equal(checkBookingPaymentGate({ to: "confirmed", paymentStatus: "unpaid" }).ok, true);
  assert.equal(pendingTtlMinutes(), 120); // default expiry 2 jam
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
    return { status: res.status, body };
  }
}

const wib = (daysAhead, hour = "09:00") =>
  `${new Date(Date.now() + daysAhead * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10)}T${hour}`;
const email = () => `p${Date.now()}${Math.floor(Math.random() * 1e5)}@test.local`;

async function newUser(role = "client") {
  const { loginLimiter, registerLimiter, bookingLimiter } = await import("../lib/rateLimit.js");
  loginLimiter.reset(); registerLimiter.reset(); bookingLimiter.reset();
  const c = new Client();
  const e = email();
  const reg = await c.req("POST", "/api/register", { json: { nama: "Penguji47", email: e, password: "rahasia-123" } });
  assert.equal(reg.status, 201);
  assert.equal((await c.req("POST", "/api/verify-email", { json: { token: reg.body.devVerificationToken } })).status, 200);
  if (role === "admin") await pool.query("UPDATE daftar_akun SET role = 'admin' WHERE email = $1", [e]);
  assert.equal((await c.req("POST", "/api/login", { json: { email: e, password: "rahasia-123" } })).status, 200);
  return c;
}

const bookingBody = (pickup, ret) => ({
  vehicleId: "toyota-avanza", cityId: "jakarta", rentalType: "self",
  pickupAt: pickup, returnAt: ret,
  customer: { name: "Penguji47", phone: "081234567890" },
});

async function cleanup(ids) {
  for (const id of ids) {
    await pool.query("DELETE FROM payments WHERE booking_id = $1", [id]);
    await pool.query("DELETE FROM bookings WHERE id = $1", [id]);
  }
}

test("expiry: pending kedaluwarsa melepas stok dan tidak bisa dibayar/dibatalkan", { skip }, async () => {
  const guest = new Client();
  const { bookingLimiter } = await import("../lib/rateLimit.js");
  bookingLimiter.reset();
  const made = await guest.req("POST", "/api/bookings", { json: bookingBody(wib(300), wib(301)) });
  assert.equal(made.status, 201);
  const id = made.body.data.id;
  assert.ok(made.body.data.pendingExpiresAt, "pendingExpiresAt harus ada");
  try {
    // Paksa lewat batas, lalu baca: lazy expiry mengubah status.
    await pool.query("UPDATE bookings SET pending_expires_at = now() - interval '1 minute' WHERE id = $1", [id]);
    const read = await guest.req("GET", `/api/bookings/${id}`, { headers: { "x-booking-token": made.body.data.accessToken } });
    assert.equal(read.body.data.status, "expired");
    const cancel = await guest.req("POST", `/api/bookings/${id}/cancel`, {
      json: {}, headers: { "x-booking-token": made.body.data.accessToken },
    });
    assert.equal(cancel.status, 409);
    // Stok terlepas: quote rentang yang sama tersedia lagi.
    const quote = await guest.req("POST", "/api/bookings/quote", { json: bookingBody(wib(300), wib(301)) });
    assert.equal(quote.status, 200);
  } finally {
    await cleanup([id]);
  }
});

test("batas pending per akun: booking ke-4 ditolak 429", { skip }, async () => {
  const c = await newUser();
  const ids = [];
  try {
    for (let i = 0; i < 3; i++) {
      const r = await c.req("POST", "/api/bookings", { json: bookingBody(wib(310 + i * 3), wib(311 + i * 3)) });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      ids.push(r.body.data.id);
    }
    const over = await c.req("POST", "/api/bookings", { json: bookingBody(wib(320), wib(321)) });
    assert.equal(over.status, 429);
    assert.equal(over.body.error.code, "TOO_MANY_PENDING_BOOKINGS");
  } finally {
    await cleanup(ids);
  }
});

test("pembayaran manual teraudit + state machine + paidRevenue + laporan", { skip }, async () => {
  const admin = await newUser("admin");
  const client = await newUser();
  const made = await client.req("POST", "/api/bookings", { json: bookingBody(wib(330), wib(332)) });
  assert.equal(made.status, 201);
  const id = made.body.data.id;
  const total = made.body.data.priceBreakdown.total;
  const pay = (json) => admin.req("PATCH", `/api/admin/bookings/${id}/payment`, { json });
  const setStatus = (status) => admin.req("PATCH", `/api/admin/bookings/${id}/status`, { json: { status } });
  try {
    // Tanpa referensi (non-tunai) ditolak; jumlah salah ditolak.
    assert.equal((await pay({ paymentStatus: "paid", paymentMethod: "QRIS" })).status, 422);
    assert.equal((await pay({ paymentStatus: "paid", paymentMethod: "QRIS", reference: "X1", amount: total - 1 })).status, 422);
    // Refund sebelum bayar ditolak.
    assert.equal((await pay({ paymentStatus: "refunded", paymentMethod: "QRIS", reference: "X1" })).status, 409);
    // Ongoing/completed sebelum lunas ditolak (confirmed boleh).
    assert.equal((await setStatus("confirmed")).status, 200);
    const ongoingEarly = await setStatus("ongoing");
    assert.equal(ongoingEarly.status, 409);
    assert.equal(ongoingEarly.body.error.code, "PAYMENT_REQUIRED");

    const dashBefore = (await admin.req("GET", "/api/admin/dashboard")).body.data.totals.paidRevenue;
    const paid = await pay({ paymentStatus: "paid", paymentMethod: "QRIS", reference: "QRIS-47-TEST", amount: total });
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    assert.equal(paid.body.data.payment_verified, true);
    assert.equal(paid.body.data.payment.amount, total);
    assert.equal(paid.body.data.payment.reference, "QRIS-47-TEST");
    assert.ok(paid.body.data.payment.paid_at);
    assert.ok(paid.body.data.payment.recorded_by);
    // paidRevenue naik tepat sebesar total.
    const dashAfter = (await admin.req("GET", "/api/admin/dashboard")).body.data.totals.paidRevenue;
    assert.equal(dashAfter - dashBefore, total);
    // Refund booking aktif ditolak; reversal tanpa alasan ditolak.
    assert.equal((await pay({ paymentStatus: "refunded", paymentMethod: "QRIS", reference: "R1" })).status, 409);
    assert.equal((await pay({ paymentStatus: "unpaid" })).status, 422);
    // Alur sah: ongoing -> completed; completed tidak boleh kembali unpaid.
    assert.equal((await setStatus("ongoing")).status, 200);
    assert.equal((await setStatus("completed")).status, 200);
    assert.equal((await pay({ paymentStatus: "unpaid", note: "coba" })).status, 409);
    // Detail memuat audit.
    const detail = await admin.req("GET", `/api/admin/bookings/${id}`);
    assert.equal(detail.body.data.payments.length, 1);
    assert.equal(detail.body.data.payments[0].entry_type, "payment");
    // Laporan berpaginasi + penanda truncated + summary konsisten.
    const page1 = await admin.req("GET", "/api/admin/reports/transactions?limit=1&page=1");
    assert.equal(page1.status, 200);
    assert.equal(page1.body.data.rows.length, 1);
    assert.equal(page1.body.data.meta.limit, 1);
    assert.equal(typeof page1.body.data.meta.truncated, "boolean");
    assert.equal(page1.body.data.summary.transactions, page1.body.data.meta.total);
    assert.ok(page1.body.data.summary.paid >= total);
  } finally {
    await cleanup([id]);
  }
});

test("paid pada cancelled ditolak; refund setelah batal sah dan keluar dari paidRevenue", { skip }, async () => {
  const admin = await newUser("admin");
  const client = await newUser();
  const a = await client.req("POST", "/api/bookings", { json: bookingBody(wib(340), wib(341)) });
  const b = await client.req("POST", "/api/bookings", { json: bookingBody(wib(343), wib(344)) });
  assert.equal(a.status, 201); assert.equal(b.status, 201);
  const [idA, idB] = [a.body.data.id, b.body.data.id];
  try {
    // A: batal dulu -> paid ditolak.
    assert.equal((await client.req("POST", `/api/bookings/${idA}/cancel`, { json: {} })).status, 200);
    const payCancelled = await admin.req("PATCH", `/api/admin/bookings/${idA}/payment`, {
      json: { paymentStatus: "paid", paymentMethod: "Tunai" },
    });
    assert.equal(payCancelled.status, 409);
    // B: lunas -> batal -> paidRevenue tidak lagi menghitungnya -> refund sah.
    const totalB = b.body.data.priceBreakdown.total;
    assert.equal((await admin.req("PATCH", `/api/admin/bookings/${idB}/payment`, {
      json: { paymentStatus: "paid", paymentMethod: "Transfer Bank", reference: "TRF-47" },
    })).status, 200);
    const dashPaid = (await admin.req("GET", "/api/admin/dashboard")).body.data.totals.paidRevenue;
    assert.equal((await client.req("POST", `/api/bookings/${idB}/cancel`, { json: {} })).status, 200);
    const dashCancelled = (await admin.req("GET", "/api/admin/dashboard")).body.data.totals.paidRevenue;
    assert.equal(dashPaid - dashCancelled, totalB);
    const refund = await admin.req("PATCH", `/api/admin/bookings/${idB}/payment`, {
      json: { paymentStatus: "refunded", paymentMethod: "Transfer Bank", reference: "REF-47" },
    });
    assert.equal(refund.status, 200);
    assert.equal(refund.body.data.payment.entry_type, "refund");
    // Refunded adalah akhir.
    assert.equal((await admin.req("PATCH", `/api/admin/bookings/${idB}/payment`, {
      json: { paymentStatus: "paid", paymentMethod: "Tunai" },
    })).status, 409);
  } finally {
    await cleanup([idA, idB]);
  }
});

test("legacy paid (1798) tidak dihitung pendapatan sampai diverifikasi ulang", { skip }, async () => {
  const admin = await newUser("admin");
  const client = await newUser();
  const made = await client.req("POST", "/api/bookings", { json: bookingBody(wib(350), wib(351)) });
  assert.equal(made.status, 201);
  const id = made.body.data.id;
  const total = made.body.data.priceBreakdown.total;
  try {
    // Simulasikan data lama hasil migrasi 1798 + audit legacy dari migrasi 1801.
    await pool.query(
      `UPDATE bookings SET status = 'completed', payment_status = 'paid',
              payment_verified = FALSE, paid_at = NULL, pending_expires_at = NULL
        WHERE id = $1`, [id]);
    await pool.query(
      `INSERT INTO payments (booking_id, entry_type, amount, to_payment_status, booking_status, note)
       VALUES ($1, 'legacy_unverified', $2, 'paid', 'completed', 'simulasi legacy')`, [id, total]);
    const dashBefore = (await admin.req("GET", "/api/admin/dashboard")).body.data.totals.paidRevenue;
    const report = await admin.req("GET", `/api/admin/reports/transactions?q=${id}`);
    assert.equal(report.body.data.summary.legacyUnverified, total);
    assert.equal(report.body.data.summary.paid, 0);
    // Verifikasi ulang dengan referensi asli -> masuk paidRevenue.
    const verify = await admin.req("PATCH", `/api/admin/bookings/${id}/payment`, {
      json: { paymentStatus: "paid", paymentMethod: "Transfer Bank", reference: "LEGACY-47" },
    });
    assert.equal(verify.status, 200, JSON.stringify(verify.body));
    assert.equal(verify.body.data.payment_verified, true);
    const dashAfter = (await admin.req("GET", "/api/admin/dashboard")).body.data.totals.paidRevenue;
    assert.equal(dashAfter - dashBefore, total);
  } finally {
    await cleanup([id]);
  }
});

test("uang bigint: total di atas 2^31 tersimpan dan terhitung tanpa overflow", { skip }, async () => {
  const admin = await newUser("admin");
  const client = await newUser();
  const made = await client.req("POST", "/api/bookings", { json: bookingBody(wib(360), wib(361)) });
  assert.equal(made.status, 201);
  const id = made.body.data.id;
  try {
    const big = 9_000_000_000; // > int32, < 2^53
    await pool.query(
      "UPDATE bookings SET vehicle_subtotal = $2, driver_subtotal = 0, discount = 0, total = $2 WHERE id = $1",
      [id, big]);
    const paid = await admin.req("PATCH", `/api/admin/bookings/${id}/payment`, {
      json: { paymentStatus: "paid", paymentMethod: "Transfer Bank", reference: "BIG-47", amount: big },
    });
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    assert.equal(paid.body.data.total, big);
    const report = await admin.req("GET", `/api/admin/reports/transactions?q=${id}`);
    assert.equal(report.body.data.summary.paid, big);
    assert.equal(report.body.data.rows[0].total, big);
  } finally {
    await cleanup([id]);
  }
});
