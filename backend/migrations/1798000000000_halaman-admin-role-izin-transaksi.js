/**
 * Halaman admin penuh (/admin):
 * - daftar_akun.account_status : status akun (active | suspended)
 * - bookings.payment_status    : status pembayaran (unpaid | paid | refunded)
 * - bookings.payment_method    : metode pembayaran (teks bebas, mis. transfer/QRIS/tunai)
 * - role_permissions           : matriks izin per role untuk halaman Role & Izin
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.addColumn("daftar_akun", {
    account_status: { type: "varchar(20)", notNull: true, default: "active" },
  });
  pgm.addConstraint("daftar_akun", "daftar_akun_account_status_check", {
    check: "account_status IN ('active', 'suspended')",
  });

  pgm.addColumns("bookings", {
    payment_status: { type: "varchar(20)", notNull: true, default: "unpaid" },
    payment_method: { type: "varchar(50)" },
  });
  pgm.addConstraint("bookings", "bookings_payment_status_check", {
    check: "payment_status IN ('unpaid', 'paid', 'refunded')",
  });
  // Transaksi yang sudah selesai/dianggap berjalan dianggap sudah dibayar,
  // supaya laporan lama tidak semuanya tampil "belum dibayar".
  pgm.sql(
    "UPDATE bookings SET payment_status = 'paid' WHERE status IN ('confirmed', 'ongoing', 'completed')"
  );

  pgm.createTable("role_permissions", {
    role: { type: "varchar(20)", notNull: true },
    permission: { type: "varchar(50)", notNull: true },
    allowed: { type: "boolean", notNull: true, default: false },
    updated_at: {
      type: "timestamptz",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
  });
  pgm.addConstraint("role_permissions", "role_permissions_pkey", {
    primaryKey: ["role", "permission"],
  });
  pgm.addConstraint("role_permissions", "role_permissions_role_check", {
    check: "role IN ('admin', 'perental', 'client')",
  });

  // Izin bawaan perental (admin selalu semua izin, client tidak ada).
  // Harus sama dengan ROLE_DEFAULTS di backend/lib/permissions.js.
  const perentalDefaults = [
    "dashboard.view",
    "vehicles.view",
    "vehicles.manage",
    "transactions.view",
    "reports.export",
  ];
  for (const permission of perentalDefaults) {
    pgm.sql(
      `INSERT INTO role_permissions (role, permission, allowed)
       VALUES ('perental', '${permission}', TRUE)
       ON CONFLICT (role, permission) DO NOTHING`
    );
  }

  // Sama seperti tabel lain: kunci akses publik Supabase (backend melewati RLS).
  pgm.sql(`
    DO $$ BEGIN
      IF to_regclass('public.role_permissions') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public."role_permissions" ENABLE ROW LEVEL SECURITY';
      END IF;
    END $$;`);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropTable("role_permissions");
  pgm.dropConstraint("bookings", "bookings_payment_status_check");
  pgm.dropColumns("bookings", ["payment_status", "payment_method"]);
  pgm.dropConstraint("daftar_akun", "daftar_akun_account_status_check");
  pgm.dropColumn("daftar_akun", "account_status");
};
