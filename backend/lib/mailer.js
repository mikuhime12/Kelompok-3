// Pengiriman email transaksional (verifikasi email & reset password)
// lewat SMTP yang diatur operator melalui environment:
//
//   SMTP_HOST, SMTP_PORT (bawaan 587), SMTP_SECURE (true untuk port 465),
//   SMTP_USER, SMTP_PASS, MAIL_FROM (mis. "Rent-Go <no-reply@contoh.id>"),
//   APP_BASE_URL (origin frontend untuk tautan, mis. https://rent-go.example)
//
// Bila SMTP belum dikonfigurasi:
// - development/test: tautan ditulis ke log server (fallback console)
//   supaya alur tetap bisa diuji lokal tanpa kredensial apa pun.
// - production: peringatan keras di log TANPA token (token tidak boleh
//   bocor ke log production) dan email dianggap tidak terkirim.
// Tidak ada kredensial bawaan yang dikarang di kode.
import nodemailer from "nodemailer";
import { runtimeConfig } from "./config.js";

export function smtpConfigured(env = process.env) {
  return Boolean(env.SMTP_HOST && env.MAIL_FROM);
}

export function appBaseUrl(env = process.env) {
  const raw =
    env.APP_BASE_URL ||
    (env.FRONTEND_ORIGIN || "").split(",")[0] ||
    "http://localhost:5173";
  return raw.trim().replace(/\/+$/, "");
}

let transporter = null;
function getTransporter(env) {
  if (!transporter) {
    const port = Number(env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure: env.SMTP_SECURE ? env.SMTP_SECURE === "true" : port === 465,
      ...(env.SMTP_USER
        ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS || "" } }
        : {}),
    });
  }
  return transporter;
}

/**
 * Kirim email berisi tautan aksi. Mengembalikan status pengiriman:
 * { delivered: boolean, via: "smtp" | "log" | "unconfigured" }.
 * Kegagalan SMTP tidak melempar error ke pemanggil (agar respons endpoint
 * tetap generik/anti-enumerasi), tetapi dicatat di log server.
 */
export async function sendActionEmail({ to, subject, intro, actionLabel, url }) {
  const env = process.env;
  if (!smtpConfigured(env)) {
    if (runtimeConfig().isProduction) {
      console.error(
        `[mailer] SMTP belum dikonfigurasi (SMTP_HOST/MAIL_FROM kosong); email "${subject}" ` +
          `ke ${to} TIDAK terkirim. Isi env SMTP agar verifikasi/reset password berfungsi.`
      );
      return { delivered: false, via: "unconfigured" };
    }
    console.log(
      `[mailer:fallback-log] SMTP belum dikonfigurasi. Email "${subject}" untuk ${to}:\n` +
        `  ${intro}\n  ${actionLabel}: ${url}`
    );
    return { delivered: false, via: "log" };
  }

  try {
    await getTransporter(env).sendMail({
      from: env.MAIL_FROM,
      to,
      subject,
      text: `${intro}\n\n${actionLabel}: ${url}\n\nBila Anda tidak merasa meminta email ini, abaikan saja.`,
      html:
        `<p>${intro}</p>` +
        `<p><a href="${url}">${actionLabel}</a></p>` +
        `<p>Bila tombol tidak bekerja, salin tautan ini: ${url}</p>` +
        `<p>Bila Anda tidak merasa meminta email ini, abaikan saja.</p>`,
    });
    return { delivered: true, via: "smtp" };
  } catch (error) {
    console.error(`[mailer] Gagal mengirim email "${subject}" ke ${to}: ${error.message}`);
    return { delivered: false, via: "smtp-error" };
  }
}

export function verificationEmail(to, token) {
  const url = `${appBaseUrl()}/?verifyToken=${encodeURIComponent(token)}`;
  return sendActionEmail({
    to,
    subject: "Verifikasi email akun Rent-Go Anda",
    intro:
      "Terima kasih sudah mendaftar di Rent-Go. Klik tautan berikut untuk " +
      "memverifikasi email Anda (berlaku 24 jam). Setelah terverifikasi Anda bisa login.",
    actionLabel: "Verifikasi email",
    url,
  });
}

export function passwordResetEmail(to, token) {
  const url = `${appBaseUrl()}/?resetToken=${encodeURIComponent(token)}`;
  return sendActionEmail({
    to,
    subject: "Reset password akun Rent-Go Anda",
    intro:
      "Kami menerima permintaan reset password untuk akun Rent-Go Anda. " +
      "Klik tautan berikut untuk membuat password baru (berlaku 1 jam).",
    actionLabel: "Reset password",
    url,
  });
}
