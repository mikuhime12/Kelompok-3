/**
 * Issue #48: audit log umum tindakan admin.
 *
 * Pembayaran manual sudah teraudit rinci di tabel payments (#47). Tabel
 * admin_audit_log mencatat tindakan admin lain (ubah role/status pengguna,
 * matriks izin, status booking, CRUD kendaraan, unggah foto) beserta
 * pelaku, request-id, dan hash IP (IP mentah tidak disimpan).
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.createTable("admin_audit_log", {
    id: {
      type: "uuid",
      primaryKey: true,
      default: pgm.func("gen_random_uuid()"),
    },
    actor_id: {
      type: "integer",
      references: "daftar_akun",
      onDelete: "SET NULL",
    },
    // Snapshot pelaku agar audit tetap terbaca walau akun dihapus.
    actor_label: { type: "varchar(200)" },
    action: { type: "varchar(60)", notNull: true },
    entity_type: { type: "varchar(40)", notNull: true },
    entity_id: { type: "varchar(100)" },
    metadata: { type: "jsonb", notNull: true, default: "{}" },
    request_id: { type: "varchar(128)" },
    ip_hash: { type: "varchar(64)" },
    created_at: {
      type: "timestamptz",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
  });
  pgm.createIndex("admin_audit_log", ["entity_type", "entity_id", "created_at"], {
    name: "admin_audit_log_entity_idx",
  });
  pgm.createIndex("admin_audit_log", ["actor_id", "created_at"], {
    name: "admin_audit_log_actor_idx",
  });

  // Sama seperti tabel lain: kunci akses publik Supabase (backend melewati RLS).
  pgm.sql(`
    DO $$ BEGIN
      IF to_regclass('public.admin_audit_log') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public."admin_audit_log" ENABLE ROW LEVEL SECURITY';
      END IF;
    END $$;`);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropTable("admin_audit_log");
};
