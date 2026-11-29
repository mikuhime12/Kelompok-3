// Unggah foto kendaraan ke Supabase Storage lewat REST API (tanpa dependensi tambahan).
// Wajib di backend/.env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Opsional: SUPABASE_BUCKET (default vehicle-photos).
// Bucket harus dibuat di dashboard Supabase dan diset "Public".
import crypto from "node:crypto";
import { ApiError } from "./http.js";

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

export const storageConfig = () => {
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const bucket = process.env.SUPABASE_BUCKET || "vehicle-photos";
  return url && key ? { url, key, bucket } : null;
};

export async function uploadVehiclePhoto(buf) {
  const type = detectImageType(buf);
  if (!type) throw new ApiError(415, "UNSUPPORTED_IMAGE", "File harus berupa gambar JPG, PNG, atau WebP yang valid.");
  if (buf.length > MAX_PHOTO_BYTES) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Ukuran foto maksimal 2 MB.");

  const cfg = storageConfig();
  if (!cfg) {
    throw new ApiError(503, "STORAGE_NOT_CONFIGURED", "Penyimpanan foto belum dikonfigurasi (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  }

  const objectPath = `vehicles/${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${EXT[type]}`;
  let response;
  try {
    response = await fetch(`${cfg.url}/storage/v1/object/${cfg.bucket}/${objectPath}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.key}`, apikey: cfg.key, "Content-Type": type, "x-upsert": "false" },
      body: buf,
    });
  } catch {
    throw new ApiError(502, "STORAGE_UNREACHABLE", "Tidak dapat menghubungi layanan penyimpanan foto.");
  }
  if (!response.ok) {
    throw new ApiError(502, "STORAGE_ERROR", "Gagal menyimpan foto. Pastikan bucket sudah dibuat dan bersifat Public.");
  }
  return `${cfg.url}/storage/v1/object/public/${cfg.bucket}/${objectPath}`;
}
