import express, { Router } from "express";
import pool from "../db.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import { PERMISSIONS, PERMISSION_KEYS, ROLES, getRolePermissions } from "../lib/permissions.js";
import { ApiError, notFound, sendData, validationError } from "../lib/http.js";
import { SLUG_RE, VEHICLE_TYPES, str } from "../lib/validation.js";
import { ACTIVE_STATUSES_SQL, BOOKING_TRANSITIONS, canTransition } from "../lib/bookingStatus.js";
import { UUID_RE } from "../lib/validation.js";
import { MAX_PHOTO_BYTES, PHOTO_TYPES, uploadVehiclePhoto } from "../lib/storage.js";

const router = Router();
const toInt = (value, fallback, max) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
};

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
  const [counts, recent, monthly, byStatus, byPayment, activity] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE role = 'client')::int AS total_clients,
        COUNT(*) FILTER (WHERE role = 'admin')::int AS total_admins,
        COUNT(*)::int AS total_users,
        COUNT(*) FILTER (WHERE account_status = 'suspended')::int AS suspended_users,
        (SELECT COUNT(*)::int FROM bookings WHERE status = 'pending_confirmation') AS pending_bookings,
        (SELECT COALESCE(SUM(total) FILTER (WHERE status <> 'cancelled'), 0)::int FROM bookings) AS total_revenue,
        (SELECT COALESCE(SUM(total) FILTER (WHERE payment_status = 'paid'), 0)::int FROM bookings) AS paid_revenue,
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
                     AND bk.status IN (${ACTIVE_STATUSES_SQL})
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
             COALESCE(b.revenue, 0)::int AS revenue
        FROM generate_series(
               date_trunc('month', now()) - interval '5 months',
               date_trunc('month', now()),
               interval '1 month'
             ) AS m(month_start)
        LEFT JOIN (
          SELECT date_trunc('month', created_at) AS month_start,
                 COUNT(*) AS booking_count,
                 COALESCE(SUM(total) FILTER (WHERE status <> 'cancelled'), 0) AS revenue
            FROM bookings
           WHERE created_at >= date_trunc('month', now()) - interval '5 months'
           GROUP BY 1
        ) b ON b.month_start = m.month_start
       ORDER BY m.month_start`),
    pool.query(`
      SELECT status, COUNT(*)::int AS total, COALESCE(SUM(total), 0)::int AS revenue
        FROM bookings GROUP BY status`),
    pool.query(`
      SELECT payment_status, COUNT(*)::int AS total, COALESCE(SUM(total), 0)::int AS revenue
        FROM bookings GROUP BY payment_status`),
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
              a.nama AS title, a.email AS detail, a.role AS badge, NULL::int AS amount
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
        revenue: row.total_revenue,
        paidRevenue: row.paid_revenue,
      },
      recentRentals: recent.rows,
      monthlyStatistics: monthly.rows,
      bookingsByStatus: byStatus.rows,
      paymentsByStatus: byPayment.rows,
      recentActivity: activity.rows,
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
  const page = toInt(req.query.page, 1, 1_000_000);
  const limit = toInt(req.query.limit, 20, 100);
  const role = typeof req.query.role === "string" ? req.query.role : "";
  const status = typeof req.query.status === "string" ? req.query.status : "";
  const q = str(req.query.q).slice(0, 100);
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
    values.push(`%${q}%`);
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
            COALESCE(SUM(b.total) FILTER (WHERE b.payment_status = 'paid'), 0)::int AS total_paid
       FROM "daftar_akun" a
       LEFT JOIN bookings b ON b.account_id = a.id
       ${where}
      GROUP BY a.id
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );
  return res.json({
    data: list.rows,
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
              COALESCE(SUM(b.total) FILTER (WHERE b.payment_status = 'paid'), 0)::int AS total_paid
         FROM "daftar_akun" a
         LEFT JOIN bookings b ON b.account_id = a.id
        WHERE a.id = $1
        GROUP BY a.id`,
      [id]
    ),
    pool.query(
      `SELECT b.id, b.status, b.payment_status, b.payment_method, b.total, b.currency,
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
  sendData(res, { ...user.rows[0], recentBookings: bookings.rows });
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
    if (role === "admin") continue;
    if (!ROLES.includes(role) || !Array.isArray(keys)) {
      throw validationError([{ field: "roles", message: `Role '${role}' tidak valid.` }]);
    }
    const allowed = new Set(keys.filter((key) => PERMISSION_KEYS.includes(key)));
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
  "pending_confirmation", "confirmed", "ongoing", "completed", "cancelled", "rejected",
];
const PAYMENT_STATUSES = ["unpaid", "paid", "refunded"];

function bookingFilters(query) {
  const values = [];
  const clauses = [];
  const status = str(query.status);
  const paymentStatus = str(query.paymentStatus);
  const q = str(query.q).slice(0, 100);
  const from = str(query.from);
  const to = str(query.to);
  if (status && BOOKING_STATUSES.includes(status)) {
    values.push(status); clauses.push(`b.status = $${values.length}`);
  }
  if (paymentStatus && PAYMENT_STATUSES.includes(paymentStatus)) {
    values.push(paymentStatus); clauses.push(`b.payment_status = $${values.length}`);
  }
  if (q) {
    values.push(`%${q}%`);
    clauses.push(
      `(b.customer_name ILIKE $${values.length} OR b.customer_phone ILIKE $${values.length}
        OR v.name ILIKE $${values.length} OR b.id::text ILIKE $${values.length})`
    );
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    values.push(from); clauses.push(`b.created_at >= $${values.length}::date`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    values.push(to); clauses.push(`b.created_at < ($${values.length}::date + interval '1 day')`);
  }
  return { values, where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "" };
}

const BOOKING_COLS = `b.id, b.status, b.payment_status, b.payment_method,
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

// GET /api/admin/bookings?status=&paymentStatus=&q=&from=&to=&page=1&limit=20
router.get("/bookings", ...requirePermission("transactions.view"), async (req, res) => {
  const page = toInt(req.query.page, 1, 1_000_000);
  const limit = toInt(req.query.limit, 20, 100);
  const offset = (page - 1) * limit;
  const { values, where } = bookingFilters(req.query);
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
    data: list.rows,
    meta: { page, limit, total: count.rows[0].total, totalPages: Math.ceil(count.rows[0].total / limit) },
  });
});

// GET /api/admin/bookings/:id — detail satu transaksi (untuk laporan/invoice).
router.get("/bookings/:id", ...requirePermission("transactions.view"), async (req, res) => {
  if (!UUID_RE.test(req.params.id)) throw notFound("BOOKING_NOT_FOUND", "Transaksi tidak ditemukan.");
  const { rows } = await pool.query(
    `SELECT ${BOOKING_COLS} ${BOOKING_JOINS} WHERE b.id = $1`,
    [req.params.id]
  );
  if (!rows[0]) throw notFound("BOOKING_NOT_FOUND", "Transaksi tidak ditemukan.");
  sendData(res, rows[0]);
});

// PATCH /api/admin/bookings/:id/payment — status & metode pembayaran.
router.patch("/bookings/:id/payment", ...requirePermission("transactions.manage"), async (req, res) => {
  const { id } = req.params;
  const paymentStatus = str(req.body?.paymentStatus);
  const paymentMethod = str(req.body?.paymentMethod).slice(0, 50) || null;
  if (!UUID_RE.test(id)) throw notFound("BOOKING_NOT_FOUND", "Transaksi tidak ditemukan.");
  if (!PAYMENT_STATUSES.includes(paymentStatus)) {
    throw validationError([{ field: "paymentStatus", message: "Status pembayaran harus unpaid, paid, atau refunded." }]);
  }
  const { rows } = await pool.query(
    `UPDATE bookings
        SET payment_status = $2, payment_method = $3, updated_at = now()
      WHERE id = $1
      RETURNING id, payment_status, payment_method`,
    [id, paymentStatus, paymentMethod]
  );
  if (!rows[0]) throw notFound("BOOKING_NOT_FOUND", "Transaksi tidak ditemukan.");
  sendData(res, rows[0]);
});

// GET /api/admin/reports/transactions?status=&paymentStatus=&q=&from=&to=
// Data laporan lengkap (maks 1000 baris) untuk diekspor ke Excel/PDF di frontend.
router.get("/reports/transactions", ...requirePermission("reports.export"), async (req, res) => {
  const { values, where } = bookingFilters(req.query);
  const [list, summary] = await Promise.all([
    pool.query(
      `SELECT ${BOOKING_COLS} ${BOOKING_JOINS} ${where}
        ORDER BY b.created_at DESC
        LIMIT 1000`,
      values
    ),
    pool.query(
      `SELECT COUNT(*)::int AS transactions,
              COALESCE(SUM(b.total) FILTER (WHERE b.status <> 'cancelled'), 0)::int AS revenue,
              COALESCE(SUM(b.total) FILTER (WHERE b.payment_status = 'paid'), 0)::int AS paid,
              COALESCE(SUM(b.total) FILTER (WHERE b.payment_status = 'unpaid'
                AND b.status NOT IN ('cancelled', 'rejected')), 0)::int AS unpaid
         ${BOOKING_JOINS} ${where}`,
      values
    ),
  ]);
  sendData(res, { rows: list.rows, summary: summary.rows[0], generatedAt: new Date().toISOString() });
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
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT id, status FROM bookings WHERE id = $1 FOR UPDATE",
      [id]
    );
    if (!found.rows[0]) throw notFound("BOOKING_NOT_FOUND", "Pemesanan tidak ditemukan.");

    const from = found.rows[0].status;
    if (!canTransition(from, status)) {
      throw new ApiError(
        409,
        "INVALID_STATUS_TRANSITION",
        `Status tidak dapat diubah dari '${from}' ke '${status}'.`
      );
    }

    const reason = status === "cancelled" || status === "rejected"
      ? (str(req.body?.reason).slice(0, 500) || null)
      : null;
    await client.query(
      `UPDATE bookings
          SET status = $2, cancel_reason = COALESCE($3, cancel_reason), updated_at = now()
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
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  sendData(res, { id, status });
});

// ---------- POST /api/admin/uploads/vehicle-photo ----------
// Body = byte mentah gambar, header Content-Type: image/jpeg | image/png | image/webp (maks 2 MB).
router.post(
  "/uploads/vehicle-photo",
  ...requirePermission("vehicles.manage"),
  express.raw({ type: PHOTO_TYPES, limit: MAX_PHOTO_BYTES }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body)) {
      throw new ApiError(415, "UNSUPPORTED_IMAGE", "Kirim file gambar JPG, PNG, atau WebP.");
    }
    sendData(res, { url: await uploadVehiclePhoto(req.body) }, 201);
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
  price: r.price,
  priceUnit: r.price_unit,
  rating: r.rating === null ? null : Number(r.rating),
  trips: r.trips,
  supportsSelf: r.supports_self,
  supportsDriver: r.supports_driver,
  active: r.active,
  stocks: r.stocks,
});

const isHttpUrl = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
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
    if (v && !isHttpUrl(v)) details.push({ field: key, message: "URL foto harus diawali http:// atau https://." });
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
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT id FROM vehicles WHERE slug = $1 FOR UPDATE", [slug]);
    if (!found.rows[0]) throw notFound("VEHICLE_NOT_FOUND", "Kendaraan tidak ditemukan.");

    const sets = [];
    const vals = [slug];
    for (const [k, col] of Object.entries(COLUMN_OF)) {
      if (out[k] !== undefined) { vals.push(out[k]); sets.push(`${col} = $${vals.length}`); }
    }
    if (sets.length) {
      await client.query(`UPDATE vehicles SET ${sets.join(", ")}, updated_at = now() WHERE slug = $1`, vals);
    }
    await writeStocks(client, found.rows[0].id, stocks);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  const { rows } = await pool.query(`SELECT ${VEHICLE_COLS} FROM vehicles v WHERE v.slug = $1`, [slug]);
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
  res.sendStatus(204);
});

export default router;
