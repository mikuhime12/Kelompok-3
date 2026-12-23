import express, { Router } from "express";
import pool from "../db.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import { PERMISSIONS, PERMISSION_KEYS, ROLES, getRolePermissions } from "../lib/permissions.js";
import { ApiError, notFound, sendData, validationError } from "../lib/http.js";
import { SLUG_RE, VEHICLE_TYPES, escapeLike, str } from "../lib/validation.js";
import { adminLimiter, uploadLimiter } from "../lib/rateLimit.js";
import { recordAdminAudit } from "../lib/audit.js";
import { logError } from "../lib/logger.js";
import { BOOKING_TRANSITIONS, activeBookingSql, canTransition } from "../lib/bookingStatus.js";
import { expireStalePending, pendingExpiresAt } from "../lib/bookingExpiry.js";
import {
  PAYMENT_STATUSES,
  checkBookingPaymentGate,
  checkPaymentTransition,
  legacyUnverifiedSql,
  verifiedPaidSql,
} from "../lib/paymentStatus.js";
import { money } from "../lib/mappers.js";
import { UUID_RE } from "../lib/validation.js";
import {
  MAX_PHOTO_BYTES,
  PHOTO_TYPES,
  deleteVehiclePhotoByUrl,
  uploadVehiclePhoto,
} from "../lib/storage.js";

const router = Router();
router.use(adminLimiter);

// Paginasi ketat: nilai tak valid = 400, bukan diam-diam diganti default
// (laporan/daftar tidak boleh terlihat lengkap padahal filter salah).
function parseAdminPagination(query, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const details = [];
  let page = 1;
  let limit = defaultLimit;
  if (query.page !== undefined) {
    page = Number(query.page);
    if (!Number.isInteger(page) || page < 1 || page > 1_000_000)
      details.push({ field: "page", message: "page harus bilangan bulat >= 1." });
  }
  if (query.limit !== undefined) {
    limit = Number(query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit)
      details.push({ field: "limit", message: `limit harus bilangan bulat 1-${maxLimit}.` });
  }
  if (details.length)
    throw new ApiError(400, "INVALID_FILTER", "Filter tidak valid.", details);
  return { page, limit };
}

function parseSearchQuery(query) {
  const q = str(query.q);
  if (q.length > 100)
    throw new ApiError(400, "INVALID_FILTER", "Filter tidak valid.", [
      { field: "q", message: "q maksimal 100 karakter." },
    ]);
  return q;
}

// Akses per endpoint diatur izin (Role & Izin), bukan lagi khusus role admin.
// Pengecualian: mengubah role/status pengguna dan matriks izin adalah
// tindakan setara admin penuh, jadi selain izin juga wajib role admin
// sungguhan — client yang kebetulan diberi izin users.manage/roles.manage
// tidak bisa mengangkat dirinya sendiri.
function requireAdminRole(req, res, next) {
  if (req.user.role !== "admin") {
    return res.status(403).json({
      error: {
        code: "FORBIDDEN",
        message: "Tindakan ini hanya untuk akun ber-role admin.",
      },
    });
  }
  return next();
}

// GET /api/admin/dashboard
router.get("/dashboard", ...requirePermission("dashboard.view"), async (_req, res) => {
  await expireStalePending(pool); // lazy expiry sebelum statistik stok/pending
  const [counts, recent, monthly, byStatus, byPayment, activity] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE role = 'client')::int AS total_clients,
        COUNT(*) FILTER (WHERE role = 'admin')::int AS total_admins,
        COUNT(*)::int AS total_users,
        COUNT(*) FILTER (WHERE account_status = 'suspended')::int AS suspended_users,
        (SELECT COUNT(*)::int FROM bookings WHERE status = 'pending_confirmation') AS pending_bookings,
        (SELECT COALESCE(SUM(total) FILTER (WHERE status NOT IN ('cancelled', 'rejected', 'expired')), 0) FROM bookings) AS total_revenue,
        (SELECT COALESCE(SUM(total) FILTER (WHERE payment_status = 'paid' AND payment_verified = TRUE AND status NOT IN ('cancelled', 'rejected', 'expired')), 0) FROM bookings) AS paid_revenue,
        (SELECT COUNT(*)::int FROM vehicles WHERE active = TRUE AND type IN ('car', 'luxury')) AS total_car_models,
        (SELECT COUNT(*)::int FROM bookings) AS total_bookings,
        (SELECT COUNT(*)::int FROM bookings WHERE status = 'ongoing') AS ongoing_bookings,
        (SELECT COALESCE(SUM(vl.stock), 0)::int
           FROM vehicle_locations vl
           JOIN vehicles v ON v.id = vl.vehicle_id
           JOIN locations l ON l.id = vl.location_id
          WHERE v.active = TRUE AND v.type IN ('car', 'luxury') AND l.active = TRUE)
          AS total_car_units,
        (SELECT COALESCE(SUM(GREATEST(vl.stock - (
                  SELECT COUNT(*) FROM bookings bk
                   WHERE bk.vehicle_id = vl.vehicle_id
                     AND bk.location_id = vl.location_id
                     AND ${activeBookingSql('bk')}
                     AND bk.pickup_at <= now() AND bk.return_at > now()
               ), 0)), 0)::int
           FROM vehicle_locations vl
           JOIN vehicles v ON v.id = vl.vehicle_id
           JOIN locations l ON l.id = vl.location_id
          WHERE v.active = TRUE AND v.type IN ('car', 'luxury') AND l.active = TRUE)
          AS available_car_units
      FROM "daftar_akun"`),
    pool.query(`
      SELECT b.id, b.status, b.customer_name, b.customer_phone, b.total,
             b.currency, b.created_at, b.pickup_at, b.return_at,
             v.slug AS vehicle_id, v.name AS vehicle_name,
             l.city AS location_city, a.id AS account_id
        FROM bookings b
        JOIN vehicles v ON v.id = b.vehicle_id
        JOIN locations l ON l.id = b.location_id
        LEFT JOIN "daftar_akun" a ON a.id = b.account_id
       ORDER BY b.created_at DESC
       LIMIT 10`),
    pool.query(`
      SELECT to_char(m.month_start, 'YYYY-MM') AS month,
             COALESCE(b.booking_count, 0)::int AS bookings,
             COALESCE(b.revenue, 0) AS revenue
        FROM generate_series(
               date_trunc('month', now()) - interval '5 months',
               date_trunc('month', now()),
               interval '1 month'
             ) AS m(month_start)
        LEFT JOIN (
          SELECT date_trunc('month', created_at) AS month_start,
                 COUNT(*) AS booking_count,
                 COALESCE(SUM(total) FILTER (WHERE status NOT IN ('cancelled', 'rejected', 'expired')), 0) AS revenue
            FROM bookings
           WHERE created_at >= date_trunc('month', now()) - interval '5 months'
           GROUP BY 1
        ) b ON b.month_start = m.month_start
       ORDER BY m.month_start`),
    pool.query(`
      SELECT status, COUNT(*)::int AS total, COALESCE(SUM(total), 0) AS revenue
        FROM bookings GROUP BY status`),
    pool.query(`
      SELECT payment_status, payment_verified, COUNT(*)::int AS total,
             COALESCE(SUM(total) FILTER (
               WHERE status NOT IN ('cancelled', 'rejected', 'expired')), 0) AS revenue
        FROM bookings GROUP BY payment_status, payment_verified`),
    pool.query(`
      (SELECT 'booking' AS kind, b.id::text AS ref_id, b.created_at,
              b.customer_name AS title,
              v.name || ' · ' || l.city AS detail, b.status AS badge, b.total AS amount
         FROM bookings b
         JOIN vehicles v ON v.id = b.vehicle_id
         JOIN locations l ON l.id = b.location_id
        ORDER BY b.created_at DESC LIMIT 8)
      UNION ALL
      (SELECT 'user' AS kind, a.id::text AS ref_id, a.created_at,
              a.nama AS title, a.email AS detail, a.role AS badge, NULL::bigint AS amount
         FROM "daftar_akun" a
        ORDER BY a.created_at DESC LIMIT 8)
      ORDER BY created_at DESC
      LIMIT 10`),
  ]);

  const row = counts.rows[0];
  res.json({
    data: {
      totals: {
        clients: row.total_clients,
        admins: row.total_admins,
        users: row.total_users,
        suspendedUsers: row.suspended_users,
        cars: row.total_car_units,
        carModels: row.total_car_models,
        availableCars: row.available_car_units,
        bookings: row.total_bookings,
        pendingBookings: row.pending_bookings,
        ongoingRentals: row.ongoing_bookings,
        revenue: money(row.total_revenue),
        paidRevenue: money(row.paid_revenue),
      },
      recentRentals: recent.rows.map((r) => ({ ...r, total: money(r.total) })),
      monthlyStatistics: monthly.rows.map((r) => ({ ...r, revenue: money(r.revenue) })),
      bookingsByStatus: byStatus.rows.map((r) => ({ ...r, revenue: money(r.revenue) })),
      paymentsByStatus: byPayment.rows.map((r) => ({ ...r, revenue: money(r.revenue) })),
      recentActivity: activity.rows.map((r) => ({ ...r, amount: money(r.amount) })),
    },
  });
});

// GET /api/admin/me/permissions — izin efektif pengguna yang sedang login,
// dipakai halaman /admin untuk menampilkan/menyembunyikan menu.
router.get("/me/permissions", requireAuth, async (req, res) => {
  sendData(res, {
    role: req.user.role,
    permissions: await getRolePermissions(req.user.role),
  });
});

// GET /api/admin/users?role=&status=active|suspended&q=&page=1&limit=20
router.get("/users", ...requirePermission("users.view"), async (req, res) => {
  const { page, limit } = parseAdminPagination(req.query);
  const role = typeof req.query.role === "string" ? req.query.role : "";
  const status = typeof req.query.status === "string" ? req.query.status : "";
  const q = parseSearchQuery(req.query);
  if (role && !ROLES.includes(role)) {
    return res.status(400).json({
      error: { code: "INVALID_ROLE", message: "Role harus admin atau client." },
    });
  }
  if (status && !["active", "suspended"].includes(status)) {
    return res.status(400).json({
      error: { code: "INVALID_STATUS", message: "Status akun harus active atau suspended." },
    });
  }

  const values = [];
  const clauses = [];
  if (role) { values.push(role); clauses.push(`a.role = $${values.length}`); }
  if (status) { values.push(status); clauses.push(`a.account_status = $${values.length}`); }
  if (q) {
    values.push(`%${escapeLike(q)}%`);
    clauses.push(`(a.nama ILIKE $${values.length} OR a.email ILIKE $${values.length} OR a.phone ILIKE $${values.length})`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const count = await pool.query(
    `SELECT COUNT(*)::int AS total FROM "daftar_akun" a ${where}`, values
  );
  const offset = (page - 1) * limit;
  const list = await pool.query(
    `SELECT a.id, a.nama, a.email, a.role, a.phone, a.account_status, a.email_verified_at, a.created_at, a.updated_at,
            COUNT(b.id)::int AS booking_count,
            COALESCE(SUM(b.total) FILTER (WHERE ${verifiedPaidSql('b')}), 0) AS total_paid
       FROM "daftar_akun" a
       LEFT JOIN bookings b ON b.account_id = a.id
       ${where}
      GROUP BY a.id
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );
  return res.json({
    data: list.rows.map((r) => ({ ...r, total_paid: money(r.total_paid) })),
    meta: { page, limit, total: count.rows[0].total, totalPages: Math.ceil(count.rows[0].total / limit) },
  });
});

// GET /api/admin/users/:id — detail pengguna + transaksi terakhirnya.
router.get("/users/:id", ...requirePermission("users.view"), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw notFound("USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  const [user, bookings] = await Promise.all([
    pool.query(
      `SELECT a.id, a.nama, a.email, a.role, a.phone, a.account_status, a.email_verified_at, a.created_at, a.updated_at,
              COUNT(b.id)::int AS booking_count,
              COALESCE(SUM(b.total) FILTER (WHERE ${verifiedPaidSql('b')}), 0) AS total_paid
         FROM "daftar_akun" a
         LEFT JOIN bookings b ON b.account_id = a.id
        WHERE a.id = $1
        GROUP BY a.id`,
      [id]
    ),
    pool.query(
      `SELECT b.id, b.status, b.payment_status, b.payment_method, b.payment_verified, b.total, b.currency,
              b.pickup_at, b.return_at, b.created_at,
              v.name AS vehicle_name, l.city AS location_city
         FROM bookings b
         JOIN vehicles v ON v.id = b.vehicle_id
         JOIN locations l ON l.id = b.location_id
        WHERE b.account_id = $1
        ORDER BY b.created_at DESC
        LIMIT 10`,
      [id]
    ),
  ]);
  if (!user.rows[0]) throw notFound("USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  sendData(res, {
    ...user.rows[0],
    total_paid: money(user.rows[0].total_paid),
    recentBookings: bookings.rows.map((r) => ({ ...r, total: money(r.total) })),
  });
});

// PATCH /api/admin/users/:id/role
router.patch("/users/:id/role", ...requirePermission("users.manage"), requireAdminRole, async (req, res) => {
  const id = Number(req.params.id);
  const { role } = req.body ?? {};
  if (!Number.isSafeInteger(id) || id < 1 || !ROLES.includes(role)) {
    return res.status(400).json({
      error: { code: "INVALID_USER_OR_ROLE", message: "ID pengguna atau role tidak valid." },
    });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await client.query(
      `SELECT id, role, account_status FROM "daftar_akun" WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!target.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: { code: "USER_NOT_FOUND", message: "Pengguna tidak ditemukan." } });
    }

    if (
      target.rows[0].role === "admin" &&
      target.rows[0].account_status === "active" &&
      role !== "admin"
    ) {
      const admins = await client.query(
        `SELECT id FROM "daftar_akun"
          WHERE role = 'admin' AND account_status = 'active' ORDER BY id FOR UPDATE`
      );
      if (admins.rowCount <= 1) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: { code: "LAST_ADMIN", message: "Role admin terakhir tidak dapat dihapus." },
        });
      }
    }

    const updated = await client.query(
      `UPDATE "daftar_akun" SET role = $2, updated_at = now()
        WHERE id = $1 RETURNING id, nama, email, role, phone, account_status, created_at`,
      [id, role]
    );
    await recordAdminAudit(client, req, {
      action: "user.role_changed",
      entityType: "user",
      entityId: id,
      metadata: { from: target.rows[0].role, to: role },
    });
    await client.query("COMMIT");
    return res.json({ data: updated.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
});


// PATCH /api/admin/users/:id/status — aktifkan / nonaktifkan (suspend) akun.
// Akun suspended tidak bisa login dan sesinya langsung tidak berlaku.
router.patch("/users/:id/status", ...requirePermission("users.manage"), requireAdminRole, async (req, res) => {
  const id = Number(req.params.id);
  const status = str(req.body?.status);
  if (!Number.isSafeInteger(id) || id < 1 || !["active", "suspended"].includes(status)) {
    return res.status(400).json({
      error: { code: "INVALID_USER_OR_STATUS", message: "ID pengguna atau status akun tidak valid." },
    });
  }
  if (id === req.user.id && status === "suspended") {
    return res.status(409).json({
      error: { code: "CANNOT_SUSPEND_SELF", message: "Anda tidak dapat menonaktifkan akun sendiri." },
    });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await client.query(
      `SELECT id, role, account_status FROM "daftar_akun" WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!target.rows[0]) {
      await client.query("ROLLBACK");
      throw notFound("USER_NOT_FOUND", "Pengguna tidak ditemukan.");
    }
    // Admin aktif terakhir tidak boleh dinonaktifkan (anti terkunci total),
    // sama seperti perlindungan demote role di atas.
    if (
      status === "suspended" &&
      target.rows[0].role === "admin" &&
      target.rows[0].account_status === "active"
    ) {
      const admins = await client.query(
        `SELECT id FROM "daftar_akun"
          WHERE role = 'admin' AND account_status = 'active' ORDER BY id FOR UPDATE`
      );
      if (admins.rowCount <= 1) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: {
            code: "LAST_ADMIN",
            message: "Admin aktif terakhir tidak dapat dinonaktifkan.",
          },
        });
      }
    }
    const { rows } = await client.query(
      `UPDATE "daftar_akun" SET account_status = $2, updated_at = now()
        WHERE id = $1
        RETURNING id, nama, email, role, phone, account_status, created_at`,
      [id, status]
    );
    await recordAdminAudit(client, req, {
      action: "user.status_changed",
      entityType: "user",
      entityId: id,
      metadata: { from: target.rows[0].account_status, to: status },
    });
    await client.query("COMMIT");
    return sendData(res, rows[0]);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
});

// ---------- Role & Izin ----------
// GET /api/admin/roles — katalog izin + matriks izin tiap role.
router.get("/roles", ...requirePermission("roles.manage"), async (_req, res) => {
  const matrix = {};
  for (const role of ROLES) {
    matrix[role] = await getRolePermissions(role);
  }
  sendData(res, { permissions: PERMISSIONS, roles: matrix });
});

// PUT /api/admin/roles — simpan matriks izin.
// Body: { roles: { client: ["dashboard.view", ...] } }
// Role admin selalu semua izin dan tidak dapat diubah (anti terkunci).
router.put("/roles", ...requirePermission("roles.manage"), requireAdminRole, async (req, res) => {
  const input = req.body?.roles;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw validationError([{ field: "roles", message: "roles wajib berupa objek { role: [izin...] }." }]);
  }
  const updates = [];
  for (const [role, keys] of Object.entries(input)) {
    if (!ROLES.includes(role) || !Array.isArray(keys)) {
      throw validationError([{ field: "roles", message: `Role '${role}' tidak valid.` }]);
    }
    // Kunci izin tak dikenal ditolak eksplisit, tidak dibuang diam-diam.
    const unknown = keys.filter((key) => !PERMISSION_KEYS.includes(key));
    if (unknown.length) {
      throw validationError([
        {
          field: "roles",
          message: `Kunci izin tidak dikenal untuk role '${role}': ${unknown.join(", ")}.`,
        },
      ]);
    }
    if (role === "admin") continue; // admin selalu semua izin
    const allowed = new Set(keys);
    for (const key of PERMISSION_KEYS) {
      updates.push([role, key, allowed.has(key)]);
    }
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const [role, permission, allowed] of updates) {
      await client.query(
        `INSERT INTO role_permissions (role, permission, allowed, updated_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (role, permission)
         DO UPDATE SET allowed = EXCLUDED.allowed, updated_at = now()`,
        [role, permission, allowed]
      );
    }
    await recordAdminAudit(client, req, {
      action: "roles.updated",
      entityType: "role_permissions",
      entityId: Object.keys(input).join(","),
      metadata: { roles: input },
    });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  const matrix = {};
  for (const role of ROLES) {
    matrix[role] = await getRolePermissions(role);
  }
  sendData(res, { permissions: PERMISSIONS, roles: matrix });
});

// ---------- Transaksi ----------
// Filter bersama daftar transaksi & laporan.
const BOOKING_STATUSES = [
  "pending_confirmation", "confirmed", "ongoing", "completed", "cancelled", "rejected", "expired",
];

// Filter tak valid = 400 INVALID_FILTER, TIDAK diabaikan diam-diam
// (sebelumnya filter salah mengembalikan semua data seolah tanpa filter).
function bookingFilters(query) {
  const values = [];
  const clauses = [];
  const details = [];
  const status = str(query.status);
  const paymentStatus = str(query.paymentStatus);
  const q = str(query.q);
  const from = str(query.from);
  const to = str(query.to);
  const isRealDate = (v) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  };
  if (status) {
    if (!BOOKING_STATUSES.includes(status))
      details.push({ field: "status", message: `status harus salah satu: ${BOOKING_STATUSES.join(", ")}.` });
    else { values.push(status); clauses.push(`b.status = $${values.length}`); }
  }
  if (paymentStatus) {
    if (!PAYMENT_STATUSES.includes(paymentStatus))
      details.push({ field: "paymentStatus", message: `paymentStatus harus salah satu: ${PAYMENT_STATUSES.join(", ")}.` });
    else { values.push(paymentStatus); clauses.push(`b.payment_status = $${values.length}`); }
  }
  if (q.length > 100)
    details.push({ field: "q", message: "q maksimal 100 karakter." });
  else if (q) {
    values.push(`%${escapeLike(q)}%`);
    clauses.push(
      `(b.customer_name ILIKE $${values.length} OR b.customer_phone ILIKE $${values.length}
        OR v.name ILIKE $${values.length} OR b.id::text ILIKE $${values.length})`
    );
  }
  if (from) {
    if (!isRealDate(from))
      details.push({ field: "from", message: "from harus tanggal valid format YYYY-MM-DD." });
    else { values.push(from); clauses.push(`b.created_at >= $${values.length}::date`); }
  }
  if (to) {
    if (!isRealDate(to))
      details.push({ field: "to", message: "to harus tanggal valid format YYYY-MM-DD." });
    else { values.push(to); clauses.push(`b.created_at < ($${values.length}::date + interval '1 day')`); }
  }
  if (isRealDate(from) && isRealDate(to) && from > to)
    details.push({ field: "from", message: "from tidak boleh setelah to." });
  if (details.length)
    throw new ApiError(400, "INVALID_FILTER", "Filter tidak valid.", details);
  return { values, where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "" };
}

const BOOKING_COLS = `b.id, b.status, b.payment_status, b.payment_method,
  b.payment_verified, b.paid_at, b.payment_reference, b.pending_expires_at,
  b.customer_name, b.customer_phone, b.rental_type, b.pickup_at, b.return_at,
  b.duration_days, b.vehicle_subtotal, b.driver_subtotal, b.discount,
  b.total, b.currency, b.cancel_reason, b.created_at, b.updated_at, b.account_id,
  v.slug AS vehicle_id, v.name AS vehicle_name,
  l.id AS location_id, l.city AS location_city,
  a.nama AS account_name, a.email AS account_email`;
const BOOKING_JOINS = `FROM bookings b
  JOIN vehicles v ON v.id = b.vehicle_id
  JOIN locations l ON l.id = b.location_id
  LEFT JOIN "daftar_akun" a ON a.id = b.account_id`;

// Kolom uang bigint -> Number agar JSON tetap angka (bukan string pg).
const bookingRow = (r) => ({
  ...r,
  vehicle_subtotal: money(r.vehicle_subtotal),
  driver_subtotal: money(r.driver_subtotal),
  discount: money(r.discount),
  total: money(r.total),
});

// GET /api/admin/bookings?status=&paymentStatus=&q=&from=&to=&page=1&limit=20
router.get("/bookings", ...requirePermission("transactions.view"), async (req, res) => {
  const { page, limit } = parseAdminPagination(req.query);
  const { values, where } = bookingFilters(req.query);
  await expireStalePending(pool);
  const offset = (page - 1) * limit;
  const [count, list] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total ${BOOKING_JOINS} ${where}`, values),
    pool.query(
      `SELECT ${BOOKING_COLS} ${BOOKING_JOINS} ${where}
        ORDER BY b.created_at DESC
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    ),
  ]);
  return res.json({
    data: list.rows.map(bookingRow),
    meta: { page, limit, total: count.rows[0].total, totalPages: Math.ceil(count.rows[0].total / limit) },
  });
});

// GET /api/admin/bookings/:id — detail satu transaksi + riwayat audit pembayaran.
router.get("/bookings/:id", ...requirePermission("transactions.view"), async (req, res) => {
  if (!UUID_RE.test(req.params.id)) throw notFound("BOOKING_NOT_FOUND", "Transaksi tidak ditemukan.");
  await expireStalePending(pool, { bookingId: req.params.id });
  const { rows } = await pool.query(
    `SELECT ${BOOKING_COLS} ${BOOKING_JOINS} WHERE b.id = $1`,
    [req.params.id]
  );
  if (!rows[0]) throw notFound("BOOKING_NOT_FOUND", "Transaksi tidak ditemukan.");
  const payments = await pool.query(
    `SELECT id, entry_type, provider, amount, currency, method, reference, paid_at,
            from_payment_status, to_payment_status, booking_status,
            recorded_by, recorded_by_label, note, created_at
       FROM payments WHERE booking_id = $1 ORDER BY created_at ASC, id ASC`,
    [req.params.id]
  );
  sendData(res, {
    ...bookingRow(rows[0]),
    payments: payments.rows.map((r) => ({ ...r, amount: money(r.amount) })),
  });
});

// PATCH /api/admin/bookings/:id/payment — catat perubahan pembayaran manual.
// State machine + audit (#47, docs/PEMBAYARAN-DAN-EXPIRY.md):
// body { paymentStatus, paymentMethod, amount?, reference?, paidAt?, note? }
// - paid/refunded: metode wajib; referensi wajib kecuali tunai; amount bila
//   dikirim harus sama dengan total (lunas penuh, DP belum didukung).
// - paid pada booking cancelled/rejected/expired ditolak; refund hanya dari
//   paid dan setelah booking batal/selesai; reversal paid->unpaid hanya
//   koreksi salah catat sebelum ongoing dan wajib alasan (note).
// - paid->paid hanya untuk verifikasi ulang pembayaran legacy (1798).
router.patch("/bookings/:id/payment", ...requirePermission("transactions.manage"), async (req, res) => {
  const { id } = req.params;
  const paymentStatus = str(req.body?.paymentStatus);
  const paymentMethod = str(req.body?.paymentMethod);
  const reference = str(req.body?.reference);
  const note = str(req.body?.note);
  if (!UUID_RE.test(id)) throw notFound("BOOKING_NOT_FOUND", "Transaksi tidak ditemukan.");
  if (!PAYMENT_STATUSES.includes(paymentStatus)) {
    throw validationError([{ field: "paymentStatus", message: "Status pembayaran harus unpaid, paid, atau refunded." }]);
  }
  const details = [];
  if (paymentMethod.length > 50)
    details.push({ field: "paymentMethod", message: "Metode pembayaran maksimal 50 karakter." });
  if (reference.length > 100)
    details.push({ field: "reference", message: "Referensi maksimal 100 karakter." });
  if (note.length > 500)
    details.push({ field: "note", message: "Catatan maksimal 500 karakter." });
  let amount = null;
  if (req.body?.amount !== undefined && req.body?.amount !== null) {
    amount = Number(req.body.amount);
    if (!Number.isSafeInteger(amount) || amount < 0)
      details.push({ field: "amount", message: "Jumlah harus bilangan bulat rupiah >= 0." });
  }
  let paidAt = null;
  if (req.body?.paidAt !== undefined && req.body?.paidAt !== null && req.body?.paidAt !== "") {
    paidAt = new Date(req.body.paidAt);
    if (Number.isNaN(paidAt.getTime()))
      details.push({ field: "paidAt", message: "paidAt harus tanggal/waktu ISO 8601." });
    else if (paidAt.getTime() > Date.now() + 5 * 60_000)
      details.push({ field: "paidAt", message: "paidAt tidak boleh di masa depan." });
  }
  if (details.length) throw validationError(details);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireStalePending(client, { bookingId: id });
    const found = await client.query(
      `SELECT id, status, payment_status, payment_verified, payment_method,
              total, currency, created_at
         FROM bookings WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!found.rows[0]) throw notFound("BOOKING_NOT_FOUND", "Transaksi tidak ditemukan.");
    const booking = found.rows[0];
    const total = money(booking.total);

    const check = checkPaymentTransition({
      bookingStatus: booking.status,
      from: booking.payment_status,
      to: paymentStatus,
      verified: booking.payment_verified,
    });
    if (!check.ok) {
      throw new ApiError(409, "INVALID_PAYMENT_TRANSITION", check.message);
    }

    // Validasi bukti pembayaran sesuai jenis transisi.
    const proof = [];
    if (check.kind === "payment" || check.kind === "refund" || check.kind === "legacy_verification") {
      if (!paymentMethod)
        proof.push({ field: "paymentMethod", message: "Metode pembayaran wajib diisi." });
      if (!reference && paymentMethod.toLowerCase() !== "tunai")
        proof.push({
          field: "reference",
          message: "Referensi pembayaran wajib diisi (nomor transaksi/transfer), kecuali pembayaran tunai.",
        });
      if (amount !== null && amount !== total)
        proof.push({
          field: "amount",
          message: `Jumlah harus sama dengan total booking (${total}); pembayaran sebagian/DP belum didukung.`,
        });
      if (paidAt && paidAt.getTime() < new Date(booking.created_at).getTime() - 24 * 3_600_000)
        proof.push({ field: "paidAt", message: "paidAt jauh sebelum booking dibuat; periksa kembali." });
    }
    if (check.kind === "reversal" && !note)
      proof.push({ field: "note", message: "Alasan pembalikan pembayaran wajib diisi (note)." });
    if (proof.length) throw validationError(proof);

    const entryAmount = amount ?? total;
    const entryPaidAt = check.kind === "reversal" ? null : (paidAt ?? new Date());
    const actorLabel = req.user.email || req.user.nama || `akun #${req.user.id}`;

    const inserted = await client.query(
      `INSERT INTO payments
         (booking_id, entry_type, provider, amount, currency, method, reference,
          paid_at, from_payment_status, to_payment_status, booking_status,
          recorded_by, recorded_by_label, note)
       VALUES ($1,$2,'manual',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING id, entry_type, provider, amount, currency, method, reference,
                 paid_at, from_payment_status, to_payment_status, booking_status,
                 recorded_by, recorded_by_label, note, created_at`,
      [
        id,
        check.kind === "legacy_verification" ? "payment" : check.kind,
        entryAmount,
        booking.currency,
        paymentMethod || booking.payment_method,
        reference || null,
        entryPaidAt ? entryPaidAt.toISOString() : null,
        booking.payment_status,
        paymentStatus,
        booking.status,
        req.user.id,
        actorLabel,
        note || (check.kind === "legacy_verification"
          ? "Verifikasi ulang pembayaran lama (legacy 1798) dengan referensi asli."
          : null),
      ]
    );

    // Keadaan terkini terdenormalisasi pada bookings.
    let updated;
    if (paymentStatus === "paid") {
      updated = await client.query(
        `UPDATE bookings
            SET payment_status = 'paid', payment_method = $2, payment_verified = TRUE,
                paid_at = $3, payment_reference = $4, payment_recorded_by = $5,
                pending_expires_at = NULL, updated_at = now()
          WHERE id = $1
          RETURNING id, status, payment_status, payment_method, payment_verified,
                    paid_at, payment_reference, pending_expires_at, total`,
        [id, paymentMethod, entryPaidAt.toISOString(), reference || null, req.user.id]
      );
    } else if (paymentStatus === "refunded") {
      updated = await client.query(
        `UPDATE bookings
            SET payment_status = 'refunded', payment_method = $2,
                payment_reference = $3, payment_recorded_by = $4,
                pending_expires_at = NULL, updated_at = now()
          WHERE id = $1
          RETURNING id, status, payment_status, payment_method, payment_verified,
                    paid_at, payment_reference, pending_expires_at, total`,
        [id, paymentMethod, reference || null, req.user.id]
      );
    } else {
      // Reversal ke unpaid: booking pending mendapat jendela expiry baru.
      updated = await client.query(
        `UPDATE bookings
            SET payment_status = 'unpaid', payment_method = NULL,
                payment_verified = FALSE, paid_at = NULL, payment_reference = NULL,
                payment_recorded_by = $2,
                pending_expires_at = CASE WHEN status = 'pending_confirmation'
                                          THEN $3::timestamptz ELSE pending_expires_at END,
                updated_at = now()
          WHERE id = $1
          RETURNING id, status, payment_status, payment_method, payment_verified,
                    paid_at, payment_reference, pending_expires_at, total`,
        [id, req.user.id, pendingExpiresAt().toISOString()]
      );
    }
    await recordAdminAudit(client, req, {
      action: "booking.payment_changed",
      entityType: "booking",
      entityId: id,
      metadata: {
        from: booking.payment_status,
        to: paymentStatus,
        kind: check.kind,
        amount: entryAmount,
        method: paymentMethod || booking.payment_method,
      },
    });
    await client.query("COMMIT");
    const row = updated.rows[0];
    return sendData(res, {
      ...row,
      total: money(row.total),
      payment: { ...inserted.rows[0], amount: money(inserted.rows[0].amount) },
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
});

// GET /api/admin/reports/transactions?status=&paymentStatus=&q=&from=&to=&page=1&limit=1000
// Laporan berpaginasi eksplisit (#47): meta.truncated = true bila masih ada
// baris di halaman berikutnya, jadi ekspor tidak terpotong diam-diam.
// summary selalu menghitung SELURUH hasil filter (bukan hanya halaman ini);
// paid hanya pembayaran terverifikasi pada booking tidak batal, pembayaran
// legacy belum terverifikasi dilaporkan terpisah.
router.get("/reports/transactions", ...requirePermission("reports.export"), async (req, res) => {
  const { page, limit } = parseAdminPagination(req.query, {
    defaultLimit: 1000,
    maxLimit: 1000,
  });
  const { values, where } = bookingFilters(req.query);
  await expireStalePending(pool);
  const offset = (page - 1) * limit;
  const [list, summary] = await Promise.all([
    pool.query(
      `SELECT ${BOOKING_COLS} ${BOOKING_JOINS} ${where}
        ORDER BY b.created_at DESC, b.id DESC
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS transactions,
              COALESCE(SUM(b.total) FILTER (WHERE b.status NOT IN ('cancelled', 'rejected', 'expired')), 0) AS revenue,
              COALESCE(SUM(b.total) FILTER (WHERE ${verifiedPaidSql("b")}), 0) AS paid,
              COALESCE(SUM(b.total) FILTER (WHERE ${legacyUnverifiedSql("b")}), 0) AS legacy_unverified,
              COUNT(*) FILTER (WHERE ${legacyUnverifiedSql("b")})::int AS legacy_unverified_count,
              COALESCE(SUM(b.total) FILTER (WHERE b.payment_status = 'refunded'), 0) AS refunded,
              COALESCE(SUM(b.total) FILTER (WHERE b.payment_status = 'unpaid'
                AND b.status NOT IN ('cancelled', 'rejected', 'expired')), 0) AS unpaid
         ${BOOKING_JOINS} ${where}`,
      values
    ),
  ]);
  const sum = summary.rows[0];
  const totalPages = Math.ceil(sum.transactions / limit);
  sendData(res, {
    rows: list.rows.map(bookingRow),
    summary: {
      transactions: sum.transactions,
      revenue: money(sum.revenue),
      paid: money(sum.paid),
      legacyUnverified: money(sum.legacy_unverified),
      legacyUnverifiedCount: sum.legacy_unverified_count,
      refunded: money(sum.refunded),
      unpaid: money(sum.unpaid),
    },
    meta: {
      page,
      limit,
      returned: list.rows.length,
      total: sum.transactions,
      totalPages,
      truncated: page < totalPages,
    },
    generatedAt: new Date().toISOString(),
  });
});

// ---------- PATCH /api/admin/bookings/:id/status ----------
router.patch("/bookings/:id/status", ...requirePermission("transactions.manage"), async (req, res) => {
  const { id } = req.params;
  const status = str(req.body?.status);
  if (!UUID_RE.test(id)) throw notFound("BOOKING_NOT_FOUND", "Pemesanan tidak ditemukan.");
  if (!Object.keys(BOOKING_TRANSITIONS).includes(status)) {
    throw validationError([{ field: "status", message: "Status tidak dikenal." }]);
  }

  const client = await pool.connect();
  let foundPaymentStatus = null;
  try {
    await client.query("BEGIN");
    await expireStalePending(client, { bookingId: id });
    const found = await client.query(
      "SELECT id, status, payment_status FROM bookings WHERE id = $1 FOR UPDATE",
      [id]
    );
    if (!found.rows[0]) throw notFound("BOOKING_NOT_FOUND", "Pemesanan tidak ditemukan.");

    const from = found.rows[0].status;
    foundPaymentStatus = found.rows[0].payment_status;
    if (!canTransition(from, status)) {
      throw new ApiError(
        409,
        "INVALID_STATUS_TRANSITION",
        `Status tidak dapat diubah dari '${from}' ke '${status}'.`
      );
    }

    // ongoing/completed wajib lunas (#47): completed tidak boleh unpaid.
    const gate = checkBookingPaymentGate({
      to: status,
      paymentStatus: found.rows[0].payment_status,
    });
    if (!gate.ok) throw new ApiError(409, gate.code, gate.message);

    if (str(req.body?.reason).length > 500) {
      throw validationError([
        { field: "reason", message: "Alasan maksimal 500 karakter." },
      ]);
    }
    const reason = status === "cancelled" || status === "rejected"
      ? (str(req.body?.reason) || null)
      : null;
    await client.query(
      `UPDATE bookings
          SET status = $2, cancel_reason = COALESCE($3, cancel_reason),
              pending_expires_at = CASE WHEN $2::varchar IN ('confirmed', 'cancelled', 'rejected')
                                        THEN NULL ELSE pending_expires_at END,
              updated_at = now()
        WHERE id = $1`,
      [id, status, reason]
    );
    if (status === "completed") {
      await client.query(
        `UPDATE vehicles SET trips = trips + 1
          WHERE id = (SELECT vehicle_id FROM bookings WHERE id = $1)`,
        [id]
      );
    }
    await recordAdminAudit(client, req, {
      action: "booking.status_changed",
      entityType: "booking",
      entityId: id,
      metadata: { from, to: status, reason },
    });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  sendData(res, { id, status, payment_status: foundPaymentStatus });
});

// ---------- POST /api/admin/uploads/vehicle-photo ----------
// Body = byte mentah gambar, header Content-Type: image/jpeg | image/png | image/webp (maks 2 MB).
router.post(
  "/uploads/vehicle-photo",
  ...requirePermission("vehicles.manage"),
  uploadLimiter,
  express.raw({ type: PHOTO_TYPES, limit: MAX_PHOTO_BYTES }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body)) {
      throw new ApiError(415, "UNSUPPORTED_IMAGE", "Kirim file gambar JPG, PNG, atau WebP.");
    }
    const url = await uploadVehiclePhoto(req.body);
    try {
      await recordAdminAudit(pool, req, {
        action: "vehicle.photo_uploaded",
        entityType: "vehicle_photo",
        entityId: url.split("/").pop(),
        metadata: { bytes: req.body.length },
      });
    } catch (error) {
      // Audit gagal tidak menggagalkan unggahan yang sudah tersimpan,
      // tetapi dicatat agar tidak hilang diam-diam.
      logError(req, "admin_audit_failed", error, { action: "vehicle.photo_uploaded" });
    }
    sendData(res, { url }, 201);
  }
);

// ---------- Kendaraan (CRUD) ----------
const VEHICLE_COLS = `v.id, v.slug, v.name, v.category, v.type, v.year, v.badge, v.badge_color,
  v.description, v.image, v.fallback_image, v.seats, v.transmission, v.fuel, v.price,
  v.price_unit, v.rating, v.trips, v.supports_self, v.supports_driver, v.active,
  COALESCE((SELECT json_agg(json_build_object('locationId', vl.location_id, 'stock', vl.stock)
                            ORDER BY vl.location_id)
              FROM vehicle_locations vl WHERE vl.vehicle_id = v.id), '[]'::json) AS stocks`;

const vehicleRow = (r) => ({
  id: r.slug,
  name: r.name,
  category: r.category,
  type: r.type,
  year: r.year,
  badge: r.badge,
  badgeColor: r.badge_color,
  description: r.description,
  image: r.image,
  fallbackImage: r.fallback_image,
  seats: r.seats,
  transmission: r.transmission,
  fuel: r.fuel,
  price: money(r.price),
  priceUnit: r.price_unit,
  rating: r.rating === null ? null : Number(r.rating),
  trips: r.trips,
  supportsSelf: r.supports_self,
  supportsDriver: r.supports_driver,
  active: r.active,
  stocks: r.stocks,
});

// URL foto wajib HTTPS (http = mixed content di halaman production).
// Pengecualian hanya localhost untuk pengembangan lokal.
const isHttpsUrl = (value) => {
  try {
    const u = new URL(value);
    if (u.protocol === "https:") return true;
    return (
      u.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(u.hostname)
    );
  } catch {
    return false;
  }
};

/** Validasi body kendaraan. `partial` = PATCH (semua field opsional). */
function parseVehicle(body, { partial }) {
  const b = body && typeof body === "object" ? body : {};
  const details = [];
  const out = {};
  const has = (k) => b[k] !== undefined;
  const text = (key, label, { max, required = false }) => {
    if (!has(key)) {
      if (required && !partial) details.push({ field: key, message: `${label} wajib diisi.` });
      return;
    }
    const v = str(b[key]);
    if (required && !v) details.push({ field: key, message: `${label} wajib diisi.` });
    else if (v.length > max) details.push({ field: key, message: `${label} maksimal ${max} karakter.` });
    else out[key] = v || null;
  };

  if (!partial) {
    const slug = str(b.id);
    if (!slug || !SLUG_RE.test(slug))
      details.push({ field: "id", message: "ID (slug) wajib: huruf kecil, angka, tanda minus." });
    else out.slug = slug;
  }
  text("name", "Nama", { max: 120, required: true });
  text("category", "Kategori", { max: 40, required: true });
  text("year", "Tahun", { max: 10 });
  text("badge", "Badge", { max: 20 });
  text("badgeColor", "Warna badge", { max: 20 });
  text("description", "Deskripsi", { max: 1000 });
  text("seats", "Kursi", { max: 20 });
  text("transmission", "Transmisi", { max: 40 });
  text("fuel", "Bahan bakar", { max: 40 });
  text("priceUnit", "Satuan harga", { max: 20 });

  if (has("type") || !partial) {
    if (!VEHICLE_TYPES.includes(b.type))
      details.push({ field: "type", message: "type harus car, motor, atau luxury." });
    else out.type = b.type;
  }
  if (has("price") || !partial) {
    const price = Number(b.price);
    if (!Number.isInteger(price) || price < 1000 || price > 100_000_000)
      details.push({ field: "price", message: "Harga harus bilangan bulat Rp 1.000 - Rp 100.000.000." });
    else out.price = price;
  }
  for (const key of ["image", "fallbackImage"]) {
    if (!has(key)) continue;
    const v = str(b[key]);
    if (v && !isHttpsUrl(v)) details.push({ field: key, message: "URL foto harus diawali https:// (http hanya untuk localhost)." });
    else if (v.length > 2000) details.push({ field: key, message: "URL foto terlalu panjang." });
    else out[key] = v || null;
  }
  for (const [key, col] of [["supportsSelf", "supports_self"], ["supportsDriver", "supports_driver"], ["active", "active"]]) {
    if (!has(key)) continue;
    if (typeof b[key] !== "boolean") details.push({ field: key, message: `${key} harus true/false.` });
    else out[col] = b[key];
  }

  let stocks;
  if (has("stocks")) {
    if (!Array.isArray(b.stocks) || b.stocks.length > 50) {
      details.push({ field: "stocks", message: "stocks harus berupa daftar {locationId, stock}." });
    } else {
      stocks = [];
      for (const [i, s] of b.stocks.entries()) {
        const locationId = str(s?.locationId);
        const stock = Number(s?.stock);
        if (!SLUG_RE.test(locationId) || !Number.isInteger(stock) || stock < 0 || stock > 1000)
          details.push({ field: `stocks[${i}]`, message: "locationId/stock tidak valid (stock 0-1000)." });
        else stocks.push({ locationId, stock });
      }
    }
  }
  if (details.length) throw validationError(details);
  return { out, stocks };
}

const COLUMN_OF = {
  name: "name", category: "category", year: "year", badge: "badge", badgeColor: "badge_color",
  description: "description", seats: "seats", transmission: "transmission", fuel: "fuel",
  priceUnit: "price_unit", type: "type", price: "price", image: "image",
  fallbackImage: "fallback_image",
  supports_self: "supports_self", supports_driver: "supports_driver", active: "active",
};

// Sinkronkan stok per hub. Hub yang tidak lagi dikirim dihapus; bila sudah punya riwayat
// booking (FK bookings -> vehicle_locations) barisnya dipertahankan dengan stock = 0.
async function writeStocks(client, vehicleDbId, stocks) {
  if (!stocks) return;
  const keep = stocks.map((s) => s.locationId);
  await client.query(
    `DELETE FROM vehicle_locations vl
      WHERE vl.vehicle_id = $1 AND vl.location_id <> ALL($2::varchar[])
        AND NOT EXISTS (SELECT 1 FROM bookings b
                         WHERE b.vehicle_id = vl.vehicle_id AND b.location_id = vl.location_id)`,
    [vehicleDbId, keep]
  );
  await client.query(
    `UPDATE vehicle_locations SET stock = 0
      WHERE vehicle_id = $1 AND location_id <> ALL($2::varchar[])`,
    [vehicleDbId, keep]
  );
  for (const s of stocks) {
    try {
      await client.query(
        `INSERT INTO vehicle_locations (vehicle_id, location_id, stock) VALUES ($1,$2,$3)
         ON CONFLICT (vehicle_id, location_id) DO UPDATE SET stock = EXCLUDED.stock`,
        [vehicleDbId, s.locationId, s.stock]
      );
    } catch (error) {
      if (error.code === "23503")
        throw validationError([{ field: "stocks", message: `Lokasi '${s.locationId}' tidak ada.` }]);
      throw error;
    }
  }
}

// GET /api/admin/vehicles?includeInactive=true
router.get("/vehicles", ...requirePermission("vehicles.view"), async (req, res) => {
  if (
    req.query.includeInactive !== undefined &&
    !["true", "false"].includes(req.query.includeInactive)
  ) {
    throw new ApiError(400, "INVALID_FILTER", "Filter tidak valid.", [
      { field: "includeInactive", message: "includeInactive harus true atau false." },
    ]);
  }
  const includeInactive = req.query.includeInactive !== "false";
  const { rows } = await pool.query(
    `SELECT ${VEHICLE_COLS} FROM vehicles v ${includeInactive ? "" : "WHERE v.active = TRUE"} ORDER BY v.id`
  );
  sendData(res, rows.map(vehicleRow));
});

// POST /api/admin/vehicles
router.post("/vehicles", ...requirePermission("vehicles.manage"), async (req, res) => {
  const { out, stocks } = parseVehicle(req.body, { partial: false });
  const client = await pool.connect();
  let slug;
  try {
    await client.query("BEGIN");
    const cols = ["slug"];
    const vals = [out.slug];
    for (const [k, col] of Object.entries(COLUMN_OF)) {
      if (out[k] !== undefined) { cols.push(col); vals.push(out[k]); }
    }
    const ins = await client.query(
      `INSERT INTO vehicles (${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")})
       RETURNING id, slug`,
      vals
    );
    await writeStocks(client, ins.rows[0].id, stocks);
    await recordAdminAudit(client, req, {
      action: "vehicle.created",
      entityType: "vehicle",
      entityId: out.slug,
      metadata: { fields: Object.keys(out) },
    });
    await client.query("COMMIT");
    slug = ins.rows[0].slug;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505")
      throw new ApiError(409, "VEHICLE_EXISTS", "ID (slug) kendaraan sudah dipakai.");
    throw error;
  } finally {
    client.release();
  }
  const { rows } = await pool.query(`SELECT ${VEHICLE_COLS} FROM vehicles v WHERE v.slug = $1`, [slug]);
  sendData(res, vehicleRow(rows[0]), 201);
});

// PATCH /api/admin/vehicles/:slug  (termasuk foto: image / fallbackImage, dan stok per hub)
router.patch("/vehicles/:slug", ...requirePermission("vehicles.manage"), async (req, res) => {
  const { slug } = req.params;
  if (!SLUG_RE.test(slug)) throw notFound("VEHICLE_NOT_FOUND", "Kendaraan tidak ditemukan.");
  const { out, stocks } = parseVehicle(req.body, { partial: true });

  const client = await pool.connect();
  let oldImages = [];
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT id, image, fallback_image FROM vehicles WHERE slug = $1 FOR UPDATE",
      [slug]
    );
    if (!found.rows[0]) throw notFound("VEHICLE_NOT_FOUND", "Kendaraan tidak ditemukan.");
    oldImages = [found.rows[0].image, found.rows[0].fallback_image].filter(Boolean);

    const sets = [];
    const vals = [slug];
    for (const [k, col] of Object.entries(COLUMN_OF)) {
      if (out[k] !== undefined) { vals.push(out[k]); sets.push(`${col} = $${vals.length}`); }
    }
    if (sets.length) {
      await client.query(`UPDATE vehicles SET ${sets.join(", ")}, updated_at = now() WHERE slug = $1`, vals);
    }
    await writeStocks(client, found.rows[0].id, stocks);
    await recordAdminAudit(client, req, {
      action: "vehicle.updated",
      entityType: "vehicle",
      entityId: slug,
      metadata: { fields: Object.keys(out), stocksChanged: Boolean(stocks) },
    });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  const { rows } = await pool.query(`SELECT ${VEHICLE_COLS} FROM vehicles v WHERE v.slug = $1`, [slug]);
  // Bersihkan foto lama di bucket kita yang sudah tidak dipakai (orphan).
  const newImages = [rows[0].image, rows[0].fallback_image].filter(Boolean);
  for (const oldUrl of oldImages) {
    if (!newImages.includes(oldUrl)) await deleteVehiclePhotoByUrl(oldUrl);
  }
  sendData(res, vehicleRow(rows[0]));
});

// DELETE /api/admin/vehicles/:slug — nonaktifkan (soft delete) agar riwayat booking tetap utuh.
router.delete("/vehicles/:slug", ...requirePermission("vehicles.manage"), async (req, res) => {
  const { slug } = req.params;
  if (!SLUG_RE.test(slug)) throw notFound("VEHICLE_NOT_FOUND", "Kendaraan tidak ditemukan.");
  const { rowCount } = await pool.query(
    "UPDATE vehicles SET active = FALSE, updated_at = now() WHERE slug = $1",
    [slug]
  );
  if (!rowCount) throw notFound("VEHICLE_NOT_FOUND", "Kendaraan tidak ditemukan.");
  await recordAdminAudit(pool, req, {
    action: "vehicle.deactivated",
    entityType: "vehicle",
    entityId: slug,
    metadata: {},
  });
  res.sendStatus(204);
});

export default router;
