import { Router } from "express";
import bcrypt from "bcrypt";
import pool from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import {
  emailActionLimiter,
  loginLimiter,
  registerLimiter,
  tokenLimiter,
} from "../lib/rateLimit.js";
import { createToken, hashToken } from "../lib/tokens.js";
import { passwordResetEmail, verificationEmail } from "../lib/mailer.js";
import { runtimeConfig } from "../lib/config.js";

const router = Router();

const VERIFY_TTL_MS = 24 * 60 * 60_000; // 24 jam
const RESET_TTL_MS = 60 * 60_000; // 1 jam
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const publicUser = (account) => ({
  id: account.id,
  nama: account.nama,
  email: account.email,
  role: account.role,
  accountStatus: account.account_status ?? "active",
  emailVerified: Boolean(account.email_verified_at),
  mustChangePassword: Boolean(account.must_change_password),
  // true hanya bila backend production menegakkan ganti password;
  // di lokal UI cukup mengingatkan agar admin/admin tetap bisa dipakai.
  passwordChangeRequired:
    Boolean(account.must_change_password) && runtimeConfig().isProduction,
});

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
}

function passwordProblem(password) {
  if (typeof password !== "string" || password.length < 8) {
    return "Password minimal 8 karakter.";
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    return "Password terlalu panjang.";
  }
  return null;
}

// Token mentah hanya dikembalikan ke respons bila operator secara eksplisit
// mengaktifkan ALLOW_DEV_AUTH_TOKENS=true di luar production (untuk
// api.test.http / pengujian lokal tanpa SMTP). Bawaan: tidak pernah.
function devTokenField(name, token) {
  if (process.env.ALLOW_DEV_AUTH_TOKENS === "true" && !runtimeConfig().isProduction) {
    return { [name]: token };
  }
  return {};
}

/** Buat token sekali pakai; token lama untuk tujuan sama dibatalkan. */
async function issueToken(accountId, purpose, ttlMs) {
  const token = createToken();
  await pool.query(
    `UPDATE auth_tokens SET used_at = now()
      WHERE account_id = $1 AND purpose = $2 AND used_at IS NULL`,
    [accountId, purpose]
  );
  await pool.query(
    `INSERT INTO auth_tokens (account_id, purpose, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + ($4 || ' milliseconds')::interval)`,
    [accountId, purpose, hashToken(token), String(ttlMs)]
  );
  return token;
}

/** Tukar token dengan account_id bila valid; token langsung hangus. */
async function consumeToken(token, purpose) {
  if (typeof token !== "string" || !token) return null;
  const { rows } = await pool.query(
    `UPDATE auth_tokens SET used_at = now()
      WHERE token_hash = $1 AND purpose = $2
        AND used_at IS NULL AND expires_at > now()
      RETURNING account_id`,
    [hashToken(token), purpose]
  );
  return rows[0]?.account_id ?? null;
}

/** Hapus sesi lain milik akun (setelah ganti/reset password). */
async function destroyOtherSessions(accountId, keepSid = null) {
  await pool.query(
    `DELETE FROM user_sessions
      WHERE sess->>'userId' = $1 AND ($2::text IS NULL OR sid <> $2)`,
    [String(accountId), keepSid]
  ).catch(() => {
    // Tabel sesi mungkin belum ada di DB yang baru dimigrasi sebagian;
    // kegagalan membersihkan sesi tidak boleh menggagalkan ganti password.
  });
}

async function findAccountByEmail(email) {
  const { rows } = await pool.query(
    `SELECT id, nama, email, password_hash, role, account_status,
            email_verified_at, must_change_password
       FROM "daftar_akun" WHERE LOWER(email) = $1`,
    [email]
  );
  return rows[0] ?? null;
}

// ---------- Registrasi + verifikasi email ----------

router.post("/register", registerLimiter, async (req, res) => {
  const { nama, email, password } = req.body ?? {};
  if (
    typeof nama !== "string" || typeof email !== "string" || typeof password !== "string" ||
    !nama.trim() || !email.trim() || !password
  ) {
    return res.status(400).json({ message: "Nama, email, dan password wajib diisi." });
  }

  const cleanName = nama.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (cleanName.length > 100 || cleanEmail.length > 100) {
    return res.status(400).json({ message: "Nama dan email maksimal 100 karakter." });
  }
  if (!EMAIL_RE.test(cleanEmail)) {
    return res.status(400).json({ message: "Format email tidak valid." });
  }
  const problem = passwordProblem(password);
  if (problem) return res.status(400).json({ message: problem });

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      `INSERT INTO "daftar_akun" (nama, email, password_hash, role)
       VALUES ($1, $2, $3, 'client')
       RETURNING id, nama, email, role, account_status, email_verified_at, must_change_password`,
      [cleanName, cleanEmail, passwordHash]
    );
    const account = rows[0];
    const token = await issueToken(account.id, "email_verification", VERIFY_TTL_MS);
    const mail = await verificationEmail(account.email, token);
    return res.status(201).json({
      message:
        mail.via === "unconfigured"
          ? "Registrasi berhasil, tetapi email verifikasi belum bisa dikirim (SMTP belum dikonfigurasi di server). Hubungi admin."
          : "Registrasi berhasil. Periksa email Anda dan klik tautan verifikasi sebelum login.",
      user: publicUser(account),
      emailDelivery: mail.via,
      ...devTokenField("devVerificationToken", token),
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ message: "Email sudah terdaftar." });
    }
    console.error("Register error:", error.message);
    return res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

router.post("/verify-email", tokenLimiter, async (req, res) => {
  try {
    const accountId = await consumeToken(req.body?.token, "email_verification");
    if (!accountId) {
      return res.status(400).json({
        message: "Tautan verifikasi tidak valid atau sudah kedaluwarsa. Minta kirim ulang email verifikasi.",
        error: { code: "INVALID_TOKEN", message: "Tautan verifikasi tidak valid atau sudah kedaluwarsa." },
      });
    }
    await pool.query(
      `UPDATE "daftar_akun"
          SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now()
        WHERE id = $1`,
      [accountId]
    );
    return res.json({ message: "Email berhasil diverifikasi. Silakan login." });
  } catch (error) {
    console.error("Verify email error:", error.message);
    return res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

// Respons selalu generik agar tidak membocorkan email mana yang terdaftar.
router.post("/resend-verification", emailActionLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  let dev = {};
  try {
    if (EMAIL_RE.test(email)) {
      const account = await findAccountByEmail(email);
      if (account && !account.email_verified_at && account.account_status !== "suspended") {
        const token = await issueToken(account.id, "email_verification", VERIFY_TTL_MS);
        await verificationEmail(account.email, token);
        dev = devTokenField("devVerificationToken", token);
      }
    }
  } catch (error) {
    console.error("Resend verification error:", error.message);
  }
  return res.json({
    message: "Bila email terdaftar dan belum terverifikasi, tautan verifikasi baru telah dikirim.",
    ...dev,
  });
});

// ---------- Lupa / reset password ----------

router.post("/forgot-password", emailActionLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  let dev = {};
  try {
    if (EMAIL_RE.test(email)) {
      const account = await findAccountByEmail(email);
      if (account && account.account_status !== "suspended") {
        const token = await issueToken(account.id, "password_reset", RESET_TTL_MS);
        await passwordResetEmail(account.email, token);
        dev = devTokenField("devResetToken", token);
      }
    }
  } catch (error) {
    console.error("Forgot password error:", error.message);
  }
  return res.json({
    message: "Bila email terdaftar, tautan reset password telah dikirim ke email tersebut.",
    ...dev,
  });
});

router.post("/reset-password", tokenLimiter, async (req, res) => {
  const { token, newPassword } = req.body ?? {};
  const problem = passwordProblem(newPassword);
  if (problem) return res.status(400).json({ message: problem });

  try {
    const accountId = await consumeToken(token, "password_reset");
    if (!accountId) {
      return res.status(400).json({
        message: "Tautan reset password tidak valid atau sudah kedaluwarsa. Minta tautan baru.",
        error: { code: "INVALID_TOKEN", message: "Tautan reset password tidak valid atau sudah kedaluwarsa." },
      });
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    // Klik tautan reset membuktikan kepemilikan email, jadi sekalian
    // tandai terverifikasi dan hapus kewajiban ganti password bawaan.
    await pool.query(
      `UPDATE "daftar_akun"
          SET password_hash = $2,
              email_verified_at = COALESCE(email_verified_at, now()),
              must_change_password = false,
              updated_at = now()
        WHERE id = $1`,
      [accountId, passwordHash]
    );
    await destroyOtherSessions(accountId);
    return res.json({ message: "Password berhasil direset. Silakan login dengan password baru." });
  } catch (error) {
    console.error("Reset password error:", error.message);
    return res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

// ---------- Login / logout / profil / ganti password ----------

router.post("/login", loginLimiter, async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return res.status(400).json({ message: "Email dan password wajib diisi." });
  }

  try {
    const account = await findAccountByEmail(email.trim().toLowerCase());
    if (!account || !(await bcrypt.compare(password, account.password_hash))) {
      return res.status(401).json({ message: "Email atau password salah." });
    }
    if (account.account_status === "suspended") {
      return res.status(403).json({
        message: "Akun Anda sedang dinonaktifkan. Hubungi admin.",
        error: { code: "ACCOUNT_SUSPENDED", message: "Akun Anda sedang dinonaktifkan. Hubungi admin." },
      });
    }
    if (!account.email_verified_at) {
      return res.status(403).json({
        message: "Email belum terverifikasi. Periksa kotak masuk Anda atau kirim ulang email verifikasi.",
        error: {
          code: "EMAIL_NOT_VERIFIED",
          message: "Email belum terverifikasi. Periksa kotak masuk Anda atau kirim ulang email verifikasi.",
        },
      });
    }

    // Rotate the session identifier after authentication to prevent session fixation.
    await regenerateSession(req);
    req.session.userId = account.id;
    return res.status(200).json({ message: "Login berhasil.", user: publicUser(account) });
  } catch (error) {
    console.error("Login error:", error.message);
    return res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

router.post("/change-password", requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  if (typeof currentPassword !== "string" || !currentPassword) {
    return res.status(400).json({ message: "Password saat ini wajib diisi." });
  }
  const problem = passwordProblem(newPassword);
  if (problem) return res.status(400).json({ message: problem });
  if (newPassword === currentPassword) {
    return res.status(400).json({ message: "Password baru harus berbeda dari password saat ini." });
  }

  try {
    const { rows } = await pool.query(
      `SELECT password_hash FROM "daftar_akun" WHERE id = $1`,
      [req.user.id]
    );
    if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
      return res.status(401).json({
        message: "Password saat ini salah.",
        error: { code: "WRONG_CURRENT_PASSWORD", message: "Password saat ini salah." },
      });
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    const updated = await pool.query(
      `UPDATE "daftar_akun"
          SET password_hash = $2, must_change_password = false, updated_at = now()
        WHERE id = $1
        RETURNING id, nama, email, role, account_status, email_verified_at, must_change_password`,
      [req.user.id, passwordHash]
    );
    // Sesi perangkat lain dikeluarkan; sesi ini dipertahankan dengan ID baru.
    await destroyOtherSessions(req.user.id, req.sessionID);
    await regenerateSession(req);
    req.session.userId = req.user.id;
    return res.json({
      message: "Password berhasil diganti.",
      user: publicUser(updated.rows[0]),
    });
  } catch (error) {
    console.error("Change password error:", error.message);
    return res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

router.post("/logout", (req, res, next) => {
  if (!req.session) return res.sendStatus(204);
  const config = runtimeConfig();
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("rentgo.sid", {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: config.sameSite,
      path: "/",
    });
    return res.sendStatus(204);
  });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

export default router;
