/**
 * Issue #47: booking pending mengunci stok + pembayaran manual tanpa audit.
 *
 * - bookings.pending_expires_at : batas booking pending belum dibayar
 *   menahan stok (default 2 jam sejak dibuat; BOOKING_PENDING_TTL_MINUTES).
 *   Booking pending lama di-backfill created_at + 2 jam, jadi yang sudah
 *   lewat langsung kedaluwarsa pada penyapuan pertama.
 * - bookings.created_ip_hash    : hash IP pembuat (batas pending per IP,
 *   IP mentah tidak disimpan).
 * - status booking baru 'expired' (ditetapkan sistem, melepas stok).
 * - payments                    : audit setiap perubahan pembayaran manual
 *   (jumlah, metode, referensi, paid_at, pelaku admin, dari/ke status).
 * - bookings.payment_verified / paid_at / payment_reference /
 *   payment_recorded_by         : keadaan pembayaran terkini terdenormalisasi.
 *   Booking lama berstatus paid (ditandai otomatis migrasi 1798 tanpa bukti)
 *   TIDAK dianggap terverifikasi: payment_verified = false dan dicatat
 *   sebagai baris audit 'legacy_unverified' ber-paid_at NULL, sehingga
 *   paidRevenue tidak mengarang pendapatan dari data lama itu. Admin dapat
 *   memverifikasinya ulang lewat endpoint pembayaran dengan referensi asli.
 * - Kolom uang menjadi bigint (harga maks Rp100 jt x 90 hari + supir
 *   melampaui integer 32-bit).
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  // --- expiry pending + batas per IP ---
  pgm.addColumns("bookings", {
    pending_expires_at: { type: "timestamptz" },
    created_ip_hash: { type: "varchar(64)" },
  });
  pgm.sql(
    `UPDATE bookings
        SET pending_expires_at = created_at + interval '2 hours'
      WHERE status = 'pending_confirmation' AND payment_status = 'unpaid'`
  );
  pgm.createIndex("bookings", ["status", "pending_expires_at"], {
    name: "bookings_pending_expiry_idx",
  });
  pgm.createIndex("bookings", "created_ip_hash", {
    name: "bookings_created_ip_hash_idx",
  });

  pgm.dropConstraint("bookings", "bookings_status_check");
  pgm.addConstraint("bookings", "bookings_status_check", {
    check:
      "status IN ('pending_confirmation', 'confirmed', 'ongoing', 'completed', " +
      "'cancelled', 'rejected', 'expired')",
  });

  // --- keadaan pembayaran terkini ---
  pgm.addColumns("bookings", {
    payment_verified: { type: "boolean", notNull: true, default: false },
    paid_at: { type: "timestamptz" },
    payment_reference: { type: "varchar(100)" },
    payment_recorded_by: {
      type: "integer",
      references: "daftar_akun",
      onDelete: "SET NULL",
    },
  });

  // --- tabel audit payments ---
  pgm.createTable("payments", {
    id: {
      type: "uuid",
      primaryKey: true,
      default: pgm.func("gen_random_uuid()"),
    },
    booking_id: {
      type: "uuid",
      notNull: true,
      references: "bookings",
      // Audit tidak boleh ikut terhapus diam-diam bersama booking.
      onDelete: "RESTRICT",
    },
    // payment | refund | reversal | legacy_unverified
    entry_type: { type: "varchar(30)", notNull: true },
    // Sumber pencatatan: 'manual' (admin) sekarang; nama gateway kelak.
    provider: { type: "varchar(30)", notNull: true, default: "manual" },
    amount: { type: "bigint", notNull: true },
    currency: { type: "varchar(3)", notNull: true, default: "IDR" },
    method: { type: "varchar(50)" },
    reference: { type: "varchar(100)" },
    // Waktu pembayaran/refund terjadi; NULL untuk legacy_unverified
    // (waktu pembayaran lama memang tidak diketahui, tidak dikarang).
    paid_at: { type: "timestamptz" },
    from_payment_status: { type: "varchar(20)" },
    to_payment_status: { type: "varchar(20)", notNull: true },
    booking_status: { type: "varchar(30)" },
    recorded_by: {
      type: "integer",
      references: "daftar_akun",
      onDelete: "SET NULL",
    },
    // Snapshot pelaku agar audit tetap terbaca walau akun dihapus.
    recorded_by_label: { type: "varchar(200)" },
    note: { type: "text" },
    created_at: {
      type: "timestamptz",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
  });
  pgm.addConstraint("payments", "payments_entry_type_check", {
    check: "entry_type IN ('payment', 'refund', 'reversal', 'legacy_unverified')",
  });
  pgm.addConstraint("payments", "payments_amount_check", {
    check: "amount >= 0",
  });
  pgm.addConstraint("payments", "payments_to_status_check", {
    check: "to_payment_status IN ('unpaid', 'paid', 'refunded')",
  });
  pgm.createIndex("payments", ["booking_id", "created_at"], {
    name: "payments_booking_created_idx",
  });
  // Referensi gateway (provider selain manual) unik: webhook yang terkirim
  // ulang tidak tercatat dua kali. Referensi manual boleh berulang
  // (satu transfer bisa membayar beberapa booking).
  pgm.sql(
    `CREATE UNIQUE INDEX payments_provider_reference_key
       ON payments (provider, reference)
      WHERE provider <> 'manual' AND reference IS NOT NULL`
  );

  // Data lama: paid tanpa bukti (penandaan otomatis migrasi 1798) dicatat
  // apa adanya sebagai legacy_unverified, bukan sebagai pembayaran sah.
  pgm.sql(
    `INSERT INTO payments
       (booking_id, entry_type, provider, amount, currency, method, reference,
        paid_at, from_payment_status, to_payment_status, booking_status,
        recorded_by, recorded_by_label, note)
     SELECT id, 'legacy_unverified', 'manual', total, currency, payment_method,
            NULL, NULL, NULL, 'paid', status, NULL, NULL,
            'Ditandai paid otomatis oleh migrasi 1798 tanpa bukti pembayaran; ' ||
            'belum terverifikasi dan tidak dihitung sebagai pendapatan.'
       FROM bookings
      WHERE payment_status = 'paid'`
  );

  // --- uang bigint (anti overflow integer) ---
  pgm.alterColumn("bookings", "vehicle_subtotal", { type: "bigint" });
  pgm.alterColumn("bookings", "driver_subtotal", { type: "bigint" });
  pgm.alterColumn("bookings", "discount", { type: "bigint" });
  pgm.alterColumn("bookings", "total", { type: "bigint" });
  pgm.alterColumn("vehicles", "price", { type: "bigint" });

  // Sama seperti tabel lain: kunci akses publik Supabase (backend melewati RLS).
  pgm.sql(`
    DO $$ BEGIN
      IF to_regclass('public.payments') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public."payments" ENABLE ROW LEVEL SECURITY';
      END IF;
    END $$;`);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.alterColumn("vehicles", "price", { type: "integer" });
  pgm.alterColumn("bookings", "total", { type: "integer" });
  pgm.alterColumn("bookings", "discount", { type: "integer" });
  pgm.alterColumn("bookings", "driver_subtotal", { type: "integer" });
  pgm.alterColumn("bookings", "vehicle_subtotal", { type: "integer" });

  pgm.dropTable("payments");
  pgm.dropColumns("bookings", [
    "payment_verified",
    "paid_at",
    "payment_reference",
    "payment_recorded_by",
  ]);

  // Booking 'expired' dikembalikan ke cancelled agar constraint lama sah.
  pgm.sql("UPDATE bookings SET status = 'cancelled' WHERE status = 'expired'");
  pgm.dropConstraint("bookings", "bookings_status_check");
  pgm.addConstraint("bookings", "bookings_status_check", {
    check:
      "status IN ('pending_confirmation', 'confirmed', 'ongoing', 'completed', " +
      "'cancelled', 'rejected')",
  });
  pgm.dropIndex("bookings", "created_ip_hash", {
    name: "bookings_created_ip_hash_idx",
  });
  pgm.dropIndex("bookings", ["status", "pending_expires_at"], {
    name: "bookings_pending_expiry_idx",
  });
  pgm.dropColumns("bookings", ["pending_expires_at", "created_ip_hash"]);
};
