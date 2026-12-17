import express, { Router } from "express";
import pool from "../db.js";
import { requireRole } from "../middleware/auth.js";
import { ApiError, notFound, sendData, validationError } from "../lib/http.js";
import { SLUG_RE, VEHICLE_TYPES, str } from "../lib/validation.js";
import { ACTIVE_STATUSES_SQL, BOOKING_TRANSITIONS, canTransition } from "../lib/bookingStatus.js";
import { UUID_RE } from "../lib/validation.js";
import { MAX_PHOTO_BYTES, PHOTO_TYPES, uploadVehiclePhoto } from "../lib/storage.js";

const router = Router();
const ROLES = ["admin", "perental", "client"];
const toInt = (value, fallback, max) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
};

router.use(requireRole("admin"));

// GET /api/admin/dashboard
router.get("/dashboard", async (_req, res) => {
  const [counts, recent, monthly] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE role = 'client')::int AS total_clients,
        COUNT(*) FILTER (WHERE role = 'perental')::int AS total_perentals,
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
      SELECT to_char(month_start, 'YYYY-MM') AS month,
             booking_count::int AS bookings,
             revenue::int AS revenue
        FROM (
          SELECT date_trunc('month', created_at) AS month_start,
                 COUNT(*) AS booking_count,
                 COALESCE(SUM(total) FILTER (WHERE status <> 'cancelled'), 0) AS revenue
            FROM bookings
           WHERE created_at >= date_trunc('month', now()) - interval '5 months'
           GROUP BY 1
        ) monthly_bookings
       ORDER BY month_start`),
  ]);

  const row = counts.rows[0];
  res.json({
    data: {
      totals: {
        clients: row.total_clients,
        perentals: row.total_perentals,
        cars: row.total_car_units,
        availableCars: row.available_car_units,
        bookings: row.total_bookings,
        ongoingRentals: row.ongoing_bookings,
      },
      recentRentals: recent.rows,
      monthlyStatistics: monthly.rows,
    },
  });
});

// GET /api/admin/users?role=client|perental|admin&page=1&limit=20
router.get("/users", async (req, res) => {
  const page = toInt(req.query.page, 1, 1_000_000);
  const limit = toInt(req.query.limit, 20, 100);
  const role = typeof req.query.role === "string" ? req.query.role : "";
  if (role && !ROLES.includes(role)) {
    return res.status(400).json({
      error: { code: "INVALID_ROLE", message: "Role harus admin, perental, atau client." },
    });
  }

  const values = role ? [role] : [];
  const where = role ? "WHERE role = $1" : "";
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM "daftar_akun" ${where}`, values);
  const offset = (page - 1) * limit;
  const list = await pool.query(
    `SELECT id, nama, email, role, phone, created_at
       FROM "daftar_akun" ${where}
      ORDER BY created_at DESC, id DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );
  return res.json({
    data: list.rows,
    meta: { page, limit, total: count.rows[0].total, totalPages: Math.ceil(count.rows[0].total / limit) },
  });
});

// PATCH /api/admin/users/:id/role
router.patch("/users/:id/role", async (req, res) => {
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
      `SELECT id, role FROM "daftar_akun" WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!target.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: { code: "USER_NOT_FOUND", message: "Pengguna tidak ditemukan." } });
    }

    if (target.rows[0].role === "admin" && role !== "admin") {
      const admins = await client.query(
        `SELECT id FROM "daftar_akun" WHERE role = 'admin' ORDER BY id FOR UPDATE`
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
        WHERE id = $1 RETURNING id, nama, email, role, phone, created_at`,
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

// GET /api/admin/bookings?page=1&limit=20
router.get("/bookings", async (req, res) => {
  const page = toInt(req.query.page, 1, 1_000_000);
  const limit = toInt(req.query.limit, 20, 100);
  const offset = (page - 1) * limit;
  const [count, list] = await Promise.all([
    pool.query("SELECT COUNT(*)::int AS total FROM bookings"),
    pool.query(`
      SELECT b.id, b.status, b.customer_name, b.customer_phone,
             b.rental_type, b.pickup_at, b.return_at, b.duration_days,
             b.total, b.currency, b.created_at, b.account_id,
             v.slug AS vehicle_id, v.name AS vehicle_name,
             l.id AS location_id, l.city AS location_city
        FROM bookings b
        JOIN vehicles v ON v.id = b.vehicle_id
        JOIN locations l ON l.id = b.location_id
       ORDER BY b.created_at DESC
       LIMIT $1 OFFSET $2`,
    [limit, offset]),
  ]);
  return res.json({
    data: list.rows,
    meta: { page, limit, total: count.rows[0].total, totalPages: Math.ceil(count.rows[0].total / limit) },
  });
});

// ---------- PATCH /api/admin/bookings/:id/status ----------
router.patch("/bookings/:id/status", async (req, res) => {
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
router.get("/vehicles", async (req, res) => {
  const includeInactive = req.query.includeInactive !== "false";
  const { rows } = await pool.query(
    `SELECT ${VEHICLE_COLS} FROM vehicles v ${includeInactive ? "" : "WHERE v.active = TRUE"} ORDER BY v.id`
  );
  sendData(res, rows.map(vehicleRow));
});

// POST /api/admin/vehicles
router.post("/vehicles", async (req, res) => {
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
router.patch("/vehicles/:slug", async (req, res) => {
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
router.delete("/vehicles/:slug", async (req, res) => {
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
