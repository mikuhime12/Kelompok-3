import { Router } from "express";
import pool from "../db.js";
import { createToken, hashToken, tokenHashMatches } from "../lib/tokens.js";
import { runtimeConfig } from "../lib/config.js";
import { ApiError, notFound, sendData, sendList, validationError } from "../lib/http.js";
import { requireRole } from "../middleware/auth.js";
import { bookingLimiter, lookupLimiter } from "../lib/rateLimit.js";
import { bookingToApi, toWib } from "../lib/mappers.js";
import {
  CANCEL_FREE_HOURS,
  QUOTE_TTL_MINUTES,
  calculatePrice,
  durationDays,
} from "../lib/pricing.js";
import {
  UUID_RE,
  normalizePhone,
  parseBookingCore,
  str,
} from "../lib/validation.js";
import {
  countActivePending,
  expireStalePending,
  hashIp,
  maxPendingPerAccount,
  maxPendingPerIp,
  pendingExpiresAt,
  pendingTtlMinutes,
} from "../lib/bookingExpiry.js";
import {
  assertRentalSupported,
  checkAvailability,
  findActiveLocation,
  findActiveVehicle,
  unavailable,
} from "../lib/availability.js";

const router = Router();

const BOOKING_SELECT = `
  SELECT b.*, v.slug AS vehicle_slug, v.name AS vehicle_name
    FROM bookings b
    JOIN vehicles v ON v.id = b.vehicle_id`;

const CANCELLABLE = ["pending_confirmation", "confirmed"];

// ---------- helper ----------

// Kode akses hanya diterima lewat header X-Booking-Token, tidak lagi
// lewat query string (?token=...) yang bocor ke log/history browser.
function readToken(req) {
  const header = req.get("x-booking-token");
  return typeof header === "string" ? header : "";
}

// Akses ke booking: token yang benar (dibandingkan dengan hash di DB)
// ATAU pemilik akun yang sedang login.
function canAccess(booking, req) {
  if (req.session?.userId && booking.account_id === req.session.userId) return true;
  return tokenHashMatches(booking.access_token_hash, readToken(req));
}

// GET /api/bookings/mine — histori booking untuk akun client yang sedang login.
router.get("/mine", ...requireRole("client", "admin"), async (req, res) => {
  await expireStalePending(pool); // lazy expiry: status terbaca mutakhir
  const { rows } = await pool.query(
    `${BOOKING_SELECT} WHERE b.account_id = $1 ORDER BY b.created_at DESC`,
    [req.user.id]
  );
  sendList(res, rows.map((row) => bookingToApi(row)));
});

const bookingNotFound = () => notFound("BOOKING_NOT_FOUND", "Pemesanan tidak ditemukan.");

/** Validasi + hitung harga. `db` = pool atau client transaksi. */
async function prepareBooking(db, input, { lock }) {
  const vehicle = await findActiveVehicle(db, input.vehicleId);
  const location = await findActiveLocation(db, input.cityId);
  assertRentalSupported(vehicle, input.rentalType);

  const available = await checkAvailability(
    db,
    vehicle.id,
    location.id,
    input.pickupAt,
    input.returnAt,
    { lock }
  );
  if (!available) throw unavailable();

  const days = durationDays(input.pickupAt, input.returnAt);
  const priceBreakdown = calculatePrice(vehicle, input.rentalType, days);
  return { vehicle, location, days, priceBreakdown };
}

function parseCustomer(body) {
  const details = [];
  const c = body?.customer && typeof body.customer === "object" ? body.customer : null;
  if (!c) {
    details.push({ field: "customer", message: "Data pelanggan wajib diisi." });
    return { details, value: null };
  }

  const name = str(c.name);
  if (!name) details.push({ field: "customer.name", message: "Nama wajib diisi." });
  else if (name.length > 100)
    details.push({ field: "customer.name", message: "Nama maksimal 100 karakter." });

  let phone = null;
  if (!str(c.phone)) {
    details.push({ field: "customer.phone", message: "Nomor telepon wajib diisi." });
  } else {
    phone = normalizePhone(c.phone);
    if (!phone)
      details.push({
        field: "customer.phone",
        message: "Nomor telepon tidak valid (contoh: +6281234567890).",
      });
  }
  return { details, value: { name, phone } };
}

// ---------- POST /api/bookings/quote ----------

router.post("/quote", async (req, res) => {
  const { details, value } = parseBookingCore(req.body);
  if (details.length) throw validationError(details);

  const { days, priceBreakdown } = await prepareBooking(pool, value, { lock: false });

  sendData(res, {
    available: true,
    durationDays: days,
    priceBreakdown,
    expiresAt: toWib(new Date(Date.now() + QUOTE_TTL_MINUTES * 60_000)),
  });
});

// ---------- POST /api/bookings ----------

// Idempotency-Key terikat pemiliknya: akun login, atau IP untuk tamu.
// Key yang sama dari pemilik berbeda adalah key yang berbeda.
async function findByIdempotencyKey(scope, key) {
  const { rows } = await pool.query(
    `${BOOKING_SELECT} WHERE b.idempotency_scope = $1 AND b.idempotency_key = $2`,
    [scope, key]
  );
  return rows[0] ?? null;
}

// Request yang sama dengan Idempotency-Key yang sama -> kembalikan booking awal.
// Payload berbeda dengan key yang sama -> 409.
function replayOrConflict(existing, input, customer) {
  const same =
    existing.vehicle_slug === input.vehicleId &&
    existing.location_id === input.cityId &&
    existing.rental_type === input.rentalType &&
    existing.pickup_at.getTime() === input.pickupAt.getTime() &&
    existing.return_at.getTime() === input.returnAt.getTime() &&
    existing.customer_name === customer.name &&
    existing.customer_phone === customer.phone;
  if (!same) {
    throw new ApiError(
      409,
      "IDEMPOTENCY_KEY_REUSED",
      "Idempotency-Key sudah dipakai untuk permintaan yang berbeda."
    );
  }
  // Replay tidak mengembalikan accessToken: database hanya menyimpan
  // hash-nya. Pemilik akun tetap bisa melihat booking lewat /mine.
  return bookingToApi(existing);
}

router.post("/", bookingLimiter, async (req, res) => {
  const core = parseBookingCore(req.body);
  const cust = parseCustomer(req.body);
  const details = [...core.details, ...cust.details];

  const keyHeader = req.get("idempotency-key");
  const idempotencyKey = keyHeader ? keyHeader.trim() : null;
  if (
    idempotencyKey !== null &&
    (idempotencyKey.length < 16 || idempotencyKey.length > 100)
  ) {
    details.push({
      field: "Idempotency-Key",
      message: "Idempotency-Key harus 16-100 karakter (pakai UUID acak).",
    });
  }
  if (details.length) throw validationError(details);

  const input = core.value;
  const customer = cust.value;

  // Booking terikat akun: akun suspended/belum terverifikasi tidak boleh
  // membuat booking, walau sesinya masih ada. Tamu tetap boleh booking.
  const accountId = req.session?.userId ?? null;
  if (accountId) {
    const { rows } = await pool.query(
      `SELECT account_status, email_verified_at, must_change_password
         FROM "daftar_akun" WHERE id = $1`,
      [accountId]
    );
    const account = rows[0];
    if (!account || account.account_status === "suspended") {
      throw new ApiError(
        403,
        "ACCOUNT_SUSPENDED",
        "Akun Anda sedang dinonaktifkan dan tidak dapat membuat pemesanan. Hubungi admin."
      );
    }
    if (!account.email_verified_at) {
      throw new ApiError(
        403,
        "EMAIL_NOT_VERIFIED",
        "Email belum terverifikasi. Verifikasi email Anda sebelum membuat pemesanan."
      );
    }
    if (account.must_change_password && runtimeConfig().isProduction) {
      throw new ApiError(
        403,
        "PASSWORD_CHANGE_REQUIRED",
        "Password bawaan wajib diganti sebelum membuat pemesanan."
      );
    }
  }
  const idempotencyScope = accountId ? `account:${accountId}` : `ip:${req.ip}`;

  if (idempotencyKey) {
    const existing = await findByIdempotencyKey(idempotencyScope, idempotencyKey);
    if (existing) return sendData(res, replayOrConflict(existing, input, customer), 201);
  }

  const ipHash = hashIp(req.ip);
  const client = await pool.connect();
  let bookingId;
  let accessToken;
  try {
    await client.query("BEGIN");

    // Batas booking pending aktif per akun/IP (#47): serialkan per pemilik
    // dengan advisory lock agar request bersamaan tidak sama-sama lolos,
    // sapu yang kedaluwarsa dulu, lalu hitung yang masih aktif.
    if (accountId) {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `pending:account:${accountId}`,
      ]);
    }
    if (ipHash) {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `pending:ip:${ipHash}`,
      ]);
    }
    await expireStalePending(client);
    const pending = await countActivePending(client, { accountId, ipHash });
    if (accountId && pending.byAccount >= maxPendingPerAccount()) {
      throw new ApiError(
        429,
        "TOO_MANY_PENDING_BOOKINGS",
        `Anda sudah memiliki ${pending.byAccount} pemesanan menunggu konfirmasi ` +
          `(maksimal ${maxPendingPerAccount()}). Selesaikan pembayaran atau batalkan salah satunya dulu.`
      );
    }
    if (pending.byIp >= maxPendingPerIp()) {
      throw new ApiError(
        429,
        "TOO_MANY_PENDING_BOOKINGS",
        `Terlalu banyak pemesanan menunggu konfirmasi dari jaringan ini ` +
          `(maksimal ${maxPendingPerIp()}). Coba lagi setelah pemesanan sebelumnya ` +
          `dikonfirmasi, dibatalkan, atau kedaluwarsa (${pendingTtlMinutes()} menit).`
      );
    }

    const { vehicle, location, days, priceBreakdown } = await prepareBooking(
      client,
      input,
      { lock: true }
    );

    accessToken = createToken(); // 64 karakter hex, dikembalikan sekali ini saja

    const inserted = await client.query(
      `INSERT INTO bookings
         (account_id, vehicle_id, location_id, rental_type, pickup_at, return_at, duration_days,
          customer_name, customer_phone,
          vehicle_subtotal, driver_subtotal, discount, total, currency,
          access_token_hash, idempotency_key, idempotency_scope,
          pending_expires_at, created_ip_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       RETURNING id`,
      [
        accountId,
        vehicle.id,
        location.id,
        input.rentalType,
        input.pickupAt.toISOString(),
        input.returnAt.toISOString(),
        days,
        customer.name,
        customer.phone,
        priceBreakdown.vehicleSubtotal,
        priceBreakdown.driverSubtotal,
        priceBreakdown.discount,
        priceBreakdown.total,
        priceBreakdown.currency,
        hashToken(accessToken),
        idempotencyKey,
        idempotencyKey ? idempotencyScope : null,
        pendingExpiresAt().toISOString(),
        ipHash,
      ]
    );
    bookingId = inserted.rows[0].id;

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});

    // Dua request dengan Idempotency-Key sama berpacu: pemenang sudah commit.
    if (err.code === "23505" && idempotencyKey) {
      const existing = await findByIdempotencyKey(idempotencyScope, idempotencyKey);
      if (existing) return sendData(res, replayOrConflict(existing, input, customer), 201);
    }
    throw err;
  } finally {
    client.release();
  }

  const { rows } = await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [bookingId]);
  sendData(res, bookingToApi(rows[0], { accessToken }), 201);
});

// ---------- GET /api/bookings/:bookingId ----------

router.get("/:bookingId", lookupLimiter, async (req, res) => {
  const { bookingId } = req.params;
  if (!UUID_RE.test(bookingId)) throw bookingNotFound();
  await expireStalePending(pool, { bookingId });

  const { rows } = await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [bookingId]);
  // 404 yang sama untuk "tidak ada" dan "token salah" agar ID tidak bisa ditebak
  if (rows.length === 0 || !canAccess(rows[0], req)) throw bookingNotFound();

  sendData(res, bookingToApi(rows[0]));
});

// ---------- POST /api/bookings/:bookingId/cancel ----------

router.post("/:bookingId/cancel", lookupLimiter, async (req, res) => {
  const { bookingId } = req.params;
  if (!UUID_RE.test(bookingId)) throw bookingNotFound();

  let reason = null;
  const rawReason = req.body?.reason;
  if (rawReason !== undefined && rawReason !== null) {
    if (typeof rawReason !== "string" || rawReason.trim().length > 500) {
      throw validationError([
        { field: "reason", message: "reason harus teks maksimal 500 karakter." },
      ]);
    }
    reason = rawReason.trim() || null;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireStalePending(client, { bookingId });

    const { rows } = await client.query(
      `${BOOKING_SELECT} WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId]
    );
    if (rows.length === 0 || !canAccess(rows[0], req)) throw bookingNotFound();

    const booking = rows[0];

    if (!CANCELLABLE.includes(booking.status)) {
      throw new ApiError(
        409,
        "BOOKING_NOT_CANCELLABLE",
        booking.status === "expired"
          ? "Pemesanan sudah kedaluwarsa karena melewati batas pembayaran/konfirmasi; silakan buat pemesanan baru."
          : "Pemesanan dengan status ini tidak dapat dibatalkan."
      );
    }

    const hoursLeft = (booking.pickup_at.getTime() - Date.now()) / 3_600_000;
    if (hoursLeft < CANCEL_FREE_HOURS) {
      throw new ApiError(
        409,
        "CANCELLATION_WINDOW_PASSED",
        `Pembatalan hanya dapat dilakukan paling lambat ${CANCEL_FREE_HOURS} jam sebelum penjemputan.`
      );
    }

    await client.query(
      `UPDATE bookings
          SET status = 'cancelled', cancel_reason = $2, pending_expires_at = NULL, updated_at = now()
        WHERE id = $1`,
      [bookingId, reason]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const { rows } = await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [bookingId]);
  sendData(res, bookingToApi(rows[0]));
});

export default router;
