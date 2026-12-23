import pool from "../db.js";
import { hasAnyPermission } from "../lib/permissions.js";
import { runtimeConfig } from "../lib/config.js";

// Endpoint yang tetap boleh dipakai saat password wajib diganti (production).
const PASSWORD_CHANGE_ALLOWED = new Set(["/api/me", "/api/change-password", "/api/logout"]);

/** Resolve the account on every request so role changes take effect immediately. */
export async function requireAuth(req, res, next) {
  try {
    const userId = req.session?.userId;
    if (!userId) {
      return res.status(401).json({
        error: { code: "UNAUTHENTICATED", message: "Silakan login terlebih dahulu." },
      });
    }

    const { rows } = await pool.query(
      `SELECT id, nama, email, role, account_status, email_verified_at, must_change_password
         FROM "daftar_akun" WHERE id = $1`,
      [userId]
    );
    if (!rows[0]) {
      req.session.destroy(() => {});
      return res.status(401).json({
        error: { code: "UNAUTHENTICATED", message: "Sesi tidak lagi berlaku. Silakan login kembali." },
      });
    }
    if (rows[0].account_status === "suspended") {
      req.session.destroy(() => {});
      return res.status(403).json({
        error: { code: "ACCOUNT_SUSPENDED", message: "Akun Anda sedang dinonaktifkan. Hubungi admin." },
      });
    }
    if (!rows[0].email_verified_at) {
      req.session.destroy(() => {});
      return res.status(403).json({
        error: {
          code: "EMAIL_NOT_VERIFIED",
          message: "Email belum terverifikasi. Periksa kotak masuk Anda atau kirim ulang email verifikasi.",
        },
      });
    }
    // Password bawaan wajib diganti sebelum memakai API lain — ditegakkan
    // di production. Di lokal (development) login admin/admin tetap bisa
    // dipakai dan UI hanya mengingatkan (lihat mustChangePassword di /me).
    const pathname = (req.originalUrl || "").split("?")[0];
    if (
      rows[0].must_change_password &&
      runtimeConfig().isProduction &&
      !PASSWORD_CHANGE_ALLOWED.has(pathname)
    ) {
      return res.status(403).json({
        error: {
          code: "PASSWORD_CHANGE_REQUIRED",
          message: "Password bawaan wajib diganti sebelum melanjutkan.",
        },
      });
    }

    req.user = rows[0];
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireRole(...roles) {
  return [requireAuth, (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: { code: "FORBIDDEN", message: "Anda tidak memiliki akses ke fitur ini." },
      });
    }
    return next();
  }];
}

/**
 * Izinkan bila role pengguna memiliki salah satu izin yang disebut
 * (diatur di halaman Role & Izin; admin selalu lolos).
 * Pemakaian: router.get("/users", ...requirePermission("users.view"), handler)
 */
export function requirePermission(...permissions) {
  return [requireAuth, async (req, res, next) => {
    try {
      if (!(await hasAnyPermission(req.user.role, permissions))) {
        return res.status(403).json({
          error: { code: "FORBIDDEN", message: "Anda tidak memiliki izin untuk bagian ini." },
        });
      }
      return next();
    } catch (error) {
      return next(error);
    }
  }];
}
