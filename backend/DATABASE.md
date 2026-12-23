# Struktur & Relasi Database

Hasil review dan revisi struktur (migrasi `1797000000000_revisi-struktur-relasi.js`).

## ERD

```mermaid
erDiagram
    daftar_akun ||--o{ bookings : "account_id (opsional, SET NULL)"
    daftar_akun ||--o{ vehicles : "owner_id (opsional, SET NULL)"
    vehicles ||--o{ vehicle_locations : "vehicle_id (CASCADE)"
    locations ||--o{ vehicle_locations : "location_id (CASCADE)"
    vehicle_locations ||--o{ bookings : "(vehicle_id, location_id) RESTRICT"

    daftar_akun { int id PK  varchar email UK  varchar password_hash  varchar role }
    vehicles { int id PK  varchar slug UK  varchar type  int price  int owner_id FK }
    locations { varchar id PK  varchar code UK  varchar city }
    vehicle_locations { int vehicle_id PK_FK  varchar location_id PK_FK  int stock }
    bookings { uuid id PK  int account_id FK  int vehicle_id FK  varchar location_id FK  varchar status }
```

`user_sessions` (milik connect-pg-simple) berdiri sendiri; `userId` disimpan di dalam kolom `sess`.

## Jenis relasi

| Relasi | Jenis | Implementasi |
|---|---|---|
| vehicles ↔ locations | **Many-to-many** | Tabel perantara `vehicle_locations`, PK komposit `(vehicle_id, location_id)`, atribut `stock` |
| daftar_akun → bookings | One-to-many | `bookings.account_id` nullable (booking tamu) |
| daftar_akun → vehicles | One-to-many | `vehicles.owner_id` nullable |
| vehicle_locations → bookings | One-to-many | FK komposit `(vehicle_id, location_id)` — **baru** |

## Ringkasan perubahan

**Dihapus**
- Tabel `vehicle_availability_locks`: 1:1 dengan `bookings`, seluruh isinya bisa diturunkan dari `bookings`, dan berisiko tidak sinkron. Ketersediaan sekarang dihitung langsung dari `bookings` aktif.
- Kolom `daftar_akun.token_version` dan `password_changed_at`: sisa rancangan JWT, tidak dipakai (aplikasi memakai session).
- FK tunggal `bookings.vehicle_id` dan `bookings.location_id`: digantikan FK komposit.

**Ditambah**
- FK komposit `bookings(vehicle_id, location_id) → vehicle_locations`: booking tidak bisa menunjuk kendaraan di hub yang tidak punya stoknya.
- `vehicles.owner_id → daftar_akun`: kendaraan dapat memiliki akun pemilik opsional.
- Partial index `bookings_active_availability_idx` untuk pengecekan stok.
- CHECK: `vehicles.type`, `price > 0`, `rating 0–5`, `trips >= 0`; `bookings` nominal ≥ 0 dan `duration_days >= 1`.
- UNIQUE `locations.code`; UNIQUE `LOWER(email)` pada `daftar_akun`.

**Diubah**
- `daftar_akun.pw` → `password_hash`.
- `writeStocks` (admin): tidak lagi menghapus semua baris stok lalu memasukkan ulang, karena itu akan melanggar FK komposit. Sekarang upsert; hub yang dihapus tetap disimpan dengan `stock = 0` bila punya riwayat booking.
- `checkAvailability`: lock `FOR UPDATE` dan penghitungan booking dipisah menjadi dua query agar booking yang di-commit saat menunggu lock tetap terhitung (mencegah double booking).
- Query kolom `available_car_units` di dashboard: versi lama mengalikan stok dengan jumlah lock (JOIN), sekarang dihitung per baris stok.

## Catatan (tidak diubah, pertimbangkan nanti)
- `vehicles.rating` dan `trips` adalah angka tersimpan tanpa tabel sumber. Bila ingin rating nyata, tambahkan tabel `reviews` (1 booking : 0..1 review).
- `bookings.customer_name/customer_phone` sengaja menyalin data (snapshot) karena booking tamu tidak punya akun.
- `vehicles.category` dan `type` sebagian tumpang tindih; `category` dipakai sebagai label tampilan dan pencarian.
- Tabel `payments` (1 booking : N audit pembayaran) ditambahkan migrasi `1801000000000` beserta expiry booking pending, status `expired`, dan kolom uang `bigint`; lihat `docs/PEMBAYARAN-DAN-EXPIRY.md`.
