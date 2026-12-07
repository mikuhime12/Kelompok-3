/** @type {import('node-pg-migrate').ColumnDefinitions | undefined} */
export const shorthands = undefined;


const ACTIVE = "'pending_confirmation', 'confirmed', 'ongoing'";

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO vehicle_locations (vehicle_id, location_id, stock)
    SELECT DISTINCT vehicle_id, location_id, 0 FROM bookings
    ON CONFLICT DO NOTHING`);

  pgm.dropTable("vehicle_availability_locks");

  pgm.sql(`ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_vehicle_id_fkey`);
  pgm.sql(`ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_location_id_fkey`);
  pgm.addConstraint("bookings", "bookings_vehicle_location_fkey", {
    foreignKeys: {
      columns: ["vehicle_id", "location_id"],
      references: "vehicle_locations(vehicle_id, location_id)",
      onDelete: "RESTRICT",
    },
  });

  pgm.createIndex("bookings", ["vehicle_id", "location_id", "pickup_at", "return_at"], {
    name: "bookings_active_availability_idx",
    where: `status IN (${ACTIVE})`,
  });

  pgm.addConstraint("bookings", "bookings_amounts_check", {
    check: "vehicle_subtotal >= 0 AND driver_subtotal >= 0 AND discount >= 0 AND total >= 0",
  });
  pgm.addConstraint("bookings", "bookings_duration_check", {
    check: "duration_days >= 1",
  });

  pgm.addColumn("vehicles", {
    owner_id: {
      type: "integer",
      references: "daftar_akun",
      onDelete: "SET NULL",
    },
  });
  pgm.createIndex("vehicles", "owner_id");

  pgm.addConstraint("vehicles", "vehicles_type_check", {
    check: "type IN ('car', 'motor', 'luxury')",
  });
  pgm.addConstraint("vehicles", "vehicles_price_check", { check: "price > 0" });
  pgm.addConstraint("vehicles", "vehicles_rating_check", {
    check: "rating IS NULL OR (rating >= 0 AND rating <= 5)",
  });
  pgm.addConstraint("vehicles", "vehicles_trips_check", { check: "trips >= 0" });

  pgm.renameColumn("daftar_akun", "pw", "password_hash");
  pgm.dropColumns("daftar_akun", ["token_version", "password_changed_at"]);
  pgm.sql(`UPDATE daftar_akun SET updated_at = created_at WHERE updated_at IS NULL`);
  pgm.alterColumn("daftar_akun", "updated_at", { notNull: true });

  pgm.sql(`ALTER TABLE daftar_akun DROP CONSTRAINT IF EXISTS daftar_akun_email_key`);
  pgm.sql(`CREATE UNIQUE INDEX daftar_akun_email_lower_key ON daftar_akun (LOWER(email))`);

  pgm.addConstraint("locations", "locations_code_key", { unique: "code" });
};

export const down = (pgm) => {
  pgm.dropConstraint("locations", "locations_code_key");

  pgm.sql(`DROP INDEX IF EXISTS daftar_akun_email_lower_key`);
  pgm.addConstraint("daftar_akun", "daftar_akun_email_key", { unique: "email" });
  pgm.alterColumn("daftar_akun", "updated_at", { notNull: false });
  pgm.addColumns("daftar_akun", {
    token_version: { type: "integer", notNull: false, default: 0 },
    password_changed_at: { type: "timestamptz" },
  });
  pgm.renameColumn("daftar_akun", "password_hash", "pw");

  pgm.dropConstraint("vehicles", "vehicles_trips_check");
  pgm.dropConstraint("vehicles", "vehicles_rating_check");
  pgm.dropConstraint("vehicles", "vehicles_price_check");
  pgm.dropConstraint("vehicles", "vehicles_type_check");
  pgm.dropIndex("vehicles", "owner_id");
  pgm.dropColumn("vehicles", "owner_id");

  pgm.dropConstraint("bookings", "bookings_duration_check");
  pgm.dropConstraint("bookings", "bookings_amounts_check");
  pgm.dropIndex("bookings", ["vehicle_id", "location_id", "pickup_at", "return_at"], {
    name: "bookings_active_availability_idx",
  });
  pgm.dropConstraint("bookings", "bookings_vehicle_location_fkey");
  pgm.addConstraint("bookings", "bookings_vehicle_id_fkey", {
    foreignKeys: { columns: "vehicle_id", references: "vehicles(id)" },
  });
  pgm.addConstraint("bookings", "bookings_location_id_fkey", {
    foreignKeys: { columns: "location_id", references: "locations(id)" },
  });

  pgm.createTable("vehicle_availability_locks", {
    id: { type: "serial", primaryKey: true },
    vehicle_id: { type: "integer", notNull: true, references: "vehicles", onDelete: "CASCADE" },
    location_id: { type: "varchar(20)", notNull: true, references: "locations" },
    booking_id: { type: "uuid", notNull: true, references: "bookings", onDelete: "CASCADE" },
    pickup_at: { type: "timestamptz", notNull: true },
    return_at: { type: "timestamptz", notNull: true },
    status: { type: "varchar(20)", notNull: true, default: "active" },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("current_timestamp") },
  });
  pgm.addConstraint("vehicle_availability_locks", "locks_status_check", {
    check: "status IN ('active', 'released')",
  });
  pgm.addConstraint("vehicle_availability_locks", "locks_return_after_pickup", {
    check: "return_at > pickup_at",
  });
  pgm.createIndex("vehicle_availability_locks", [
    "vehicle_id",
    "location_id",
    "status",
    "pickup_at",
    "return_at",
  ]);
  pgm.createIndex("vehicle_availability_locks", "booking_id");
  pgm.sql(`
    INSERT INTO vehicle_availability_locks
      (vehicle_id, location_id, booking_id, pickup_at, return_at, status)
    SELECT vehicle_id, location_id, id, pickup_at, return_at,
           CASE WHEN status IN (${ACTIVE}) THEN 'active' ELSE 'released' END
      FROM bookings`);
  pgm.sql(`ALTER TABLE vehicle_availability_locks ENABLE ROW LEVEL SECURITY`);
};
