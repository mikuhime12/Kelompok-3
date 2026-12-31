// Pengiriman email transaksional (verifikasi email & reset password).
// Dua jalur, dipilih otomatis dari environment:
//
// 1) Brevo HTTPS API (UTAMA untuk production di Railway free/trial):
//    Railway Free/Trial/Hobby memblokir outbound SMTP, jadi Gmail SMTP
//    selalu timeout dari sana. HTTPS (port 443) tidak diblokir.
//      BREVO_API_KEY  kunci API Brevo (RAHASIA, hanya di Railway Variables)
//      MAIL_FROM      sender terverifikasi di Brevo,
//                     mis. "Rent-Go <no-reply@contoh.id>" atau email saja
//    Aktivasi: buat akun brevo.com, verifikasi sender email, buat API key
//    (Settings > SMTP & API > API Keys), isi BREVO_API_KEY + MAIL_FROM
//    di Railway Variables, redeploy. Lihat docs/DEPLOY.md.
//
// 2) SMTP nodemailer (fallback bila BREVO_API_KEY kosong, mis. lokal/VPS):
//      SMTP_HOST, SMTP_PORT (bawaan 587), SMTP_SECURE (true untuk 465),
//      SMTP_USER, SMTP_PASS, MAIL_FROM
//
//   APP_BASE_URL (origin frontend untuk tautan, mis. https://rent-go.example)
//
// Bila keduanya belum dikonfigurasi:
// - development/test: tautan ditulis ke log server (fallback console)
//   supaya alur tetap bisa diuji lokal tanpa kredensial apa pun.
// - production: peringatan keras di log TANPA token (token tidak boleh
//   bocor ke log production) dan email dianggap tidak terkirim.
// Tidak ada kredensial bawaan yang dikarang di kode.
import nodemailer from "nodemailer";
import { runtimeConfig } from "./config.js";

export function brevoConfigured(env = process.env) {
  return Boolean(env.BREVO_API_KEY && env.MAIL_FROM);
}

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

// "Rent-Go <no-reply@contoh.id>" -> { name: "Rent-Go", email: "no-reply@contoh.id" }
// "no-reply@contoh.id"           -> { email: "no-reply@contoh.id" }
export function parseMailFrom(raw) {
  const value = String(raw || "").trim();
  const match = value.match(/^(.*?)\s*<\s*([^<>\s]+@[^<>\s]+)\s*>$/);
  if (match) {
    const name = match[1].replace(/^"|"$/g, "").trim();
    return name ? { name, email: match[2] } : { email: match[2] };
  }
  return { email: value };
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

async function sendViaBrevo(env, { to, subject, text, html }) {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": env.BREVO_API_KEY,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: parseMailFrom(env.MAIL_FROM),
      to: [{ email: to }],
      subject,
      textContent: text,
      htmlContent: html,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    // Jangan sertakan API key; body error Brevo tidak memuat key.
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    throw new Error(`Brevo API HTTP ${response.status} ${detail}`.trim());
  }
}

/**
 * Kirim email berisi tautan aksi. Mengembalikan status pengiriman:
 * { delivered: boolean, via: "brevo" | "smtp" | "log" | "unconfigured" | ... }.
 * Kegagalan kirim tidak melempar error ke pemanggil (agar respons endpoint
 * tetap generik/anti-enumerasi), tetapi dicatat di log server.
 */
export async function sendActionEmail({ to, subject, intro, actionLabel, url }) {
  const env = process.env;
  const text = `${intro}\n\n${actionLabel}: ${url}\n\nBila Anda tidak merasa meminta email ini, abaikan saja.`;
  const html =
    `<p>${intro}</p>` +
    `<p><a href="${url}">${actionLabel}</a></p>` +
    `<p>Bila tombol tidak bekerja, salin tautan ini: ${url}</p>` +
    `<p>Bila Anda tidak merasa meminta email ini, abaikan saja.</p>`;

  if (brevoConfigured(env)) {
    try {
      await sendViaBrevo(env, { to, subject, text, html });
      return { delivered: true, via: "brevo" };
    } catch (error) {
      console.error(`[mailer] Gagal mengirim email "${subject}" ke ${to} via Brevo: ${error.message}`);
      return { delivered: false, via: "brevo-error" };
    }
  }

  if (!smtpConfigured(env)) {
    if (runtimeConfig().isProduction) {
      console.error(
        `[mailer] Email belum dikonfigurasi (BREVO_API_KEY/MAIL_FROM atau SMTP_HOST/MAIL_FROM kosong); ` +
          `email "${subject}" ke ${to} TIDAK terkirim. Di Railway free/trial pakai Brevo HTTPS API ` +
          `(SMTP diblokir); lihat docs/DEPLOY.md.`
      );
      return { delivered: false, via: "unconfigured" };
    }
    console.log(
      `[mailer:fallback-log] Email belum dikonfigurasi. Email "${subject}" untuk ${to}:\n` +
        `  ${intro}\n  ${actionLabel}: ${url}`
    );
    return { delivered: false, via: "log" };
  }

  try {
    await getTransporter(env).sendMail({ from: env.MAIL_FROM, to, subject, text, html });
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
