# Struktur & Relasi Database Rent-Go (SRK)

Skema PostgreSQL dibangun oleh migrasi `node-pg-migrate` di
`backend/migrations/` (1792–1803). Jalankan `npm run migrate-up` lalu
`npm run seed` dari folder `backend` (seed production tidak menimpa data
yang sudah ada). Dokumen disinkronkan 23 Desember 2026 (issue #32)
dengan skema hasil migrasi penuh.

## ERD

```mermaid
erDiagram
    daftar_akun ||--o{ bookings : "account_id (opsional, SET NULL)"
    daftar_akun ||--o{ vehicles : "owner_id (opsional, SET NULL)"
    daftar_akun ||--o{ auth_tokens : "account_id"
    daftar_akun ||--o{ payments : "recorded_by (SET NULL)"
    daftar_akun ||--o{ admin_audit_log : "actor_id (SET NULL)"
    vehicles ||--o{ vehicle_locations : "vehicle_id (CASCADE)"
    locations ||--o{ vehicle_locations : "location_id (CASCADE)"
    vehicle_locations ||--o{ bookings : "(vehicle_id, location_id) RESTRICT"
    bookings ||--o{ payments : "booking_id (RESTRICT)"
```

`user_sessions` (connect-pg-simple) berdiri sendiri; `userId` di dalam
kolom `sess`. `role_permissions` adalah matriks izin per role.
`pgmigrations` milik node-pg-migrate.

## Tabel

| Tabel | Isi penting |
|---|---|
| `daftar_akun` | `id, nama, email (unik case-insensitive), password_hash, role (admin\|client), phone, account_status (active\|suspended), email_verified_at, must_change_password` (kolom lama; pemaksaan ganti password dibatalkan migrasi 1802 — akun bawaan `admin`/`admin` tetap apa adanya, keputusan pemilik), timestamps |
| `auth_tokens` | Token verifikasi email/reset password: hanya `token_hash`, `purpose`, `expires_at`, `used_at` (sekali pakai) |
| `user_sessions` | Sesi cookie server-side (`sid, sess, expire`) |
| `locations` | Hub: `id (slug), code (unik), name, status, city, icon, color, sort_order, active, latitude, longitude` |
| `vehicles` | Armada: `id, slug (unik), name, category, type (car\|motor\|luxury), year, badge, badge_color, description, image, fallback_image, seats, transmission, fuel, price (bigint), price_unit, rating, trips, supports_self, supports_driver, active, owner_id` |
| `vehicle_locations` | Stok per hub, PK komposit `(vehicle_id, location_id)`, `stock` |
| `bookings` | `id (UUID), account_id (nullable = tamu), vehicle_id, location_id, rental_type, pickup_at, return_at, duration_days, status (pending_confirmation\|confirmed\|ongoing\|completed\|cancelled\|rejected\|expired), customer_name, customer_phone, vehicle_subtotal/driver_subtotal/discount/total (bigint), currency, idempotency_key + idempotency_scope, access_token_hash, cancel_reason, payment_status (unpaid\|paid\|refunded), payment_method, payment_verified, paid_at, payment_reference, payment_recorded_by, pending_expires_at, created_ip_hash`, timestamps |
| `payments` | Audit pembayaran manual (#47): `booking_id, entry_type (payment\|refund\|reversal\|legacy_unverified), provider, amount (bigint), currency, method, reference, paid_at, from/to_payment_status, booking_status, recorded_by + recorded_by_label, note` |
| `role_permissions` | Matriks izin: PK `(role, permission)`, `allowed`. Role `admin` selalu semua izin di kode |
| `admin_audit_log` | Audit tindakan admin (#48): `actor_id + actor_label, action, entity_type, entity_id, metadata (jsonb tersaring), request_id, ip_hash` |

## Relasi & aturan penting

- **Many-to-many** vehicles ↔ locations lewat `vehicle_locations`;
  booking memakai FK komposit `(vehicle_id, location_id)` sehingga tidak
  bisa menunjuk kendaraan di hub tanpa stoknya.
- Ketersediaan dihitung langsung dari `bookings` aktif (tabel
  `vehicle_availability_locks` lama dihapus migrasi 1797) dengan lock
  anti double-booking.
- Booking pending belum dibayar kedaluwarsa lewat `pending_expires_at`
  (default 2 jam, `BOOKING_PENDING_TTL_MINUTES`) menjadi `expired`;
  rincian `docs/PEMBAYARAN-DAN-EXPIRY.md`.
- `paidRevenue` hanya menghitung `payment_status='paid'` +
  `payment_verified=true` pada booking tidak batal; pembayaran legacy
  migrasi 1798 dicatat `legacy_unverified` di `payments` sampai admin
  memverifikasi ulang dengan referensi asli.
- Token (kode akses booking, verifikasi, reset) hanya disimpan sebagai
  hash; IP pembuat booking/audit hanya hash SHA-256.
- Row Level Security diaktifkan pada tabel publik agar tidak terbuka
  lewat API publik Supabase; backend melewati RLS dengan koneksi
  langsung.
- CHECK penting: `vehicles.type`, `price > 0`, `rating 0–5`,
  `bookings` nominal ≥ 0 dan `duration_days ≥ 1`, status booking &
  pembayaran sesuai daftar di atas.

## Catatan

- `vehicles.rating`/`trips` angka tersimpan tanpa tabel sumber
  (rating nyata butuh tabel `reviews` kelak).
- `bookings.customer_name/customer_phone` snapshot (booking tamu tanpa
  akun).
- Kontrak API: `backend/API_CONTRACT.md`. Operasional:
  `docs/OPERASIONAL.md`.
