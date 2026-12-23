// Unggah foto kendaraan ke Supabase Storage lewat REST API (tanpa dependensi tambahan).
// Wajib di backend/.env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Opsional: SUPABASE_BUCKET (default vehicle-photos).
// Bucket harus dibuat di dashboard Supabase dan diset "Public" (foto
// kendaraan memang publik; jangan unggah dokumen pribadi ke bucket ini).
//
// Pengaman (#48):
// - Nilai placeholder contoh .env.example dianggap BELUM terkonfigurasi.
// - Setiap fetch ke Supabase memakai timeout (SUPABASE_TIMEOUT_MS,
//   default 10 detik) agar request admin tidak menggantung.
// - Metadata EXIF/XMP/teks dibuang sebelum unggah (lokasi GPS kamera
//   tidak ikut terpublikasi).
// - Foto lama yang diganti/dihapus dari kendaraan dibersihkan dari bucket
//   (deleteVehiclePhotoByUrl) agar tidak jadi orphan.
import crypto from "node:crypto";
import { ApiError } from "./http.js";
import { log } from "./logger.js";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Deteksi tipe gambar dari byte awal (bukan dari header yang bisa dipalsukan). */
export function detectImageType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

const PLACEHOLDER_RE =
  /(\[project-ref\]|placeholder|contoh|example|isi[-_]|your[-_]|ganti[-_]|x{8,})/i;

export function storageConfig(env = process.env) {
  const url = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bucket = (env.SUPABASE_BUCKET || "vehicle-photos").trim();
  if (!url || !key || PLACEHOLDER_RE.test(url) || PLACEHOLDER_RE.test(key)) {
    return null;
  }
  try {
    const parsed = new URL(url);
    const local = ["localhost", "127.0.0.1"].includes(parsed.hostname);
    if (parsed.protocol !== "https:" && !local) return null;
  } catch {
    return null;
  }
  return { url, key, bucket };
}

function storageTimeoutMs(env = process.env) {
  const n = Number(env.SUPABASE_TIMEOUT_MS);
  return Number.isInteger(n) && n >= 1000 && n <= 60_000 ? n : 10_000;
}

/** Buang segmen APP1 (EXIF/XMP) dan APP13/APP14 non-esensial dari JPEG. */
function stripJpeg(buf) {
  const parts = [buf.subarray(0, 2)]; // SOI
  let offset = 2;
  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff) return buf; // struktur tak dikenal: jangan rusak file
    const marker = buf[offset + 1];
    if (marker === 0xda) break; // SOS: sisanya data gambar
    if (marker === 0xd9) break; // EOI
    const length = buf.readUInt16BE(offset + 2);
    if (length < 2 || offset + 2 + length > buf.length) return buf;
    const segment = buf.subarray(offset, offset + 2 + length);
    // APP1 = EXIF/XMP, APP13 = Photoshop IRB, COM = komentar bebas.
    if (![0xe1, 0xed, 0xfe].includes(marker)) parts.push(segment);
    offset += 2 + length;
  }
  parts.push(buf.subarray(offset));
  return Buffer.concat(parts);
}

/** Buang chunk eXIf/tEXt/iTXt/zTXt dari PNG. */
function stripPng(buf) {
  const parts = [buf.subarray(0, 8)];
  let offset = 8;
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    const end = offset + 12 + length;
    if (end > buf.length) return buf;
    if (!["eXIf", "tEXt", "iTXt", "zTXt"].includes(type)) {
      parts.push(buf.subarray(offset, end));
    }
    offset = end;
    if (type === "IEND") break;
  }
  if (offset < buf.length) parts.push(buf.subarray(offset));
  return Buffer.concat(parts);
}

/** Buang chunk EXIF/XMP dari WebP dan perbaiki ukuran RIFF. */
function stripWebp(buf) {
  const parts = [];
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const type = buf.subarray(offset, offset + 4).toString("ascii");
    const length = buf.readUInt32LE(offset + 4);
    const padded = length + (length % 2);
    const end = offset + 8 + padded;
    if (end > buf.length) return buf;
    if (!["EXIF", "XMP "].includes(type)) parts.push(buf.subarray(offset, end));
    offset = end;
  }
  const body = Buffer.concat([buf.subarray(8, 12), ...parts]);
  const header = Buffer.alloc(8);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

/** Buang metadata (EXIF/GPS/XMP/teks) sesuai tipe gambar. */
export function stripImageMetadata(buf, type = detectImageType(buf)) {
  if (!Buffer.isBuffer(buf)) return buf;
  try {
    if (type === "image/jpeg") return stripJpeg(buf);
    if (type === "image/png") return stripPng(buf);
    if (type === "image/webp") return stripWebp(buf);
  } catch {
    return buf; // gagal strip tidak boleh merusak unggahan
  }
  return buf;
}

export async function uploadVehiclePhoto(buf, { env = process.env, fetchImpl = fetch } = {}) {
  const type = detectImageType(buf);
  if (!type) throw new ApiError(415, "UNSUPPORTED_IMAGE", "File harus berupa gambar JPG, PNG, atau WebP yang valid.");
  if (buf.length > MAX_PHOTO_BYTES) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Ukuran foto maksimal 2 MB.");

  const cfg = storageConfig(env);
  if (!cfg) {
    throw new ApiError(503, "STORAGE_NOT_CONFIGURED", "Penyimpanan foto belum dikonfigurasi (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  }

  const clean = stripImageMetadata(buf, type);
  const objectPath = `vehicles/${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${EXT[type]}`;
  let response;
  try {
    response = await fetchImpl(`${cfg.url}/storage/v1/object/${cfg.bucket}/${objectPath}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.key}`, apikey: cfg.key, "Content-Type": type, "x-upsert": "false" },
      body: clean,
      signal: AbortSignal.timeout(storageTimeoutMs(env)),
    });
  } catch {
    throw new ApiError(502, "STORAGE_UNREACHABLE", "Tidak dapat menghubungi layanan penyimpanan foto.");
  }
  if (!response.ok) {
    throw new ApiError(502, "STORAGE_ERROR", "Gagal menyimpan foto. Pastikan bucket sudah dibuat dan bersifat Public.");
  }
  return `${cfg.url}/storage/v1/object/public/${cfg.bucket}/${objectPath}`;
}

/**
 * Hapus objek foto dari bucket kita berdasarkan URL publiknya (pembersihan
 * orphan saat foto kendaraan diganti/dihapus). URL di luar bucket kita
 * diabaikan. Best-effort: kegagalan hanya dicatat, tidak menggagalkan
 * operasi admin yang sudah tersimpan.
 */
export async function deleteVehiclePhotoByUrl(url, { env = process.env, fetchImpl = fetch } = {}) {
  const cfg = storageConfig(env);
  if (!cfg || typeof url !== "string") return false;
  const prefix = `${cfg.url}/storage/v1/object/public/${cfg.bucket}/`;
  if (!url.startsWith(prefix)) return false;
  const objectPath = url.slice(prefix.length).split(/[?#]/)[0];
  if (!objectPath || objectPath.includes("..")) return false;
  try {
    const response = await fetchImpl(
      `${cfg.url}/storage/v1/object/${cfg.bucket}/${objectPath}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${cfg.key}`, apikey: cfg.key },
        signal: AbortSignal.timeout(storageTimeoutMs(env)),
      }
    );
    if (!response.ok) {
      log("warn", "storage_orphan_delete_failed", { objectPath, status: response.status });
      return false;
    }
    return true;
  } catch (error) {
    log("warn", "storage_orphan_delete_failed", {
      objectPath,
      errorMessage: error?.message,
    });
    return false;
  }
}
