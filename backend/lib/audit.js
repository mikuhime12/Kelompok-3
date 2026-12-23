// Audit log tindakan admin (tabel admin_audit_log, migrasi 1803).
// Pembayaran manual sudah teraudit rinci di tabel payments (#47); tabel ini
// mencatat tindakan admin lain: ubah role/status pengguna, matriks izin,
// status booking, CRUD kendaraan, unggah foto. Metadata disaring lewat
// redact() agar secret tidak ikut tersimpan; IP disimpan sebagai hash.
import crypto from "node:crypto";
import { redact } from "./logger.js";

export const hashIp = (ip) =>
  ip ? crypto.createHash("sha256").update(String(ip)).digest("hex") : null;

/**
 * Catat satu tindakan admin. `db` = pool atau client transaksi (pakai
 * client agar audit atomik dengan perubahan datanya).
 */
export async function recordAdminAudit(db, req, { action, entityType, entityId, metadata }) {
  const actorLabel =
    req?.user?.email || req?.user?.nama || (req?.user?.id ? `akun #${req.user.id}` : null);
  await db.query(
    `INSERT INTO admin_audit_log
       (actor_id, actor_label, action, entity_type, entity_id, metadata, request_id, ip_hash)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)`,
    [
      req?.user?.id ?? null,
      actorLabel,
      action,
      entityType,
      entityId === undefined || entityId === null ? null : String(entityId),
      JSON.stringify(redact(metadata ?? {})),
      req?.requestId ?? null,
      hashIp(req?.ip),
    ]
  );
}
