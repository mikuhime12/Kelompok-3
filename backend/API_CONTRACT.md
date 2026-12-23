# API Contract — Backend Rent-Go

Dokumen ini adalah kontrak REST API dari sisi **server** (Express + PostgreSQL). Ditujukan untuk pengembang backend: rute, aturan validasi, skema database, bentuk respons yang dihasilkan, dan aturan keamanan.

Untuk perspektif pemakaian di sisi klien (pemetaan UI, langkah migrasi frontend), lihat [`../API_CONTRACT.md`](../API_CONTRACT.md).

Setiap endpoint ditandai **TERIMPLEMENTASI** (sudah ada kode di `backend/server.js`) atau **RANCANGAN** (belum dibangun).

## Daftar isi

1. [Konvensi server](#konvensi-server)
2. [Skema database](#skema-database)
3. [Bentuk respons](#bentuk-respons)
4. [Model resource](#model-resource)
5. [Autentikasi (TERIMPLEMENTASI)](#autentikasi-terimplementasi)
6. [Autentikasi JWT & hashing password (RANCANGAN)](#autentikasi-jwt-dan-hashing-password-rancangan)
7. [Lokasi hub (RANCANGAN)](#lokasi-hub-rancangan)
8. [Armada kendaraan (RANCANGAN)](#armada-kendaraan-rancangan)
9. [Pemesanan (RANCANGAN)](#pemesanan-rancangan)
10. [Endpoint admin (RANCANGAN)](#endpoint-admin-rancangan)
11. [Keamanan dan aturan implementasi](#keamanan-dan-aturan-implementasi)
12. [Status implementasi](#status-implementasi)

## Konvensi server

- Base path: `/api`. Endpoint autentikasi sudah jalan memakai `/api/register` dan `/api/login` (tanpa versi). Endpoint rancangan memakai path yang sama.
- Port: `process.env.PORT || 3000`.
- Format: `application/json; charset=utf-8` (`express.json()`).
- CORS: origin frontend via `process.env.FRONTEND_ORIGIN` (default `http://localhost:5173`).
- Waktu: ISO 8601 dengan offset zona waktu, misalnya `2026-10-15T09:00:00+07:00`.
- Uang: bilangan bulat Rupiah (IDR), tanpa pemisah ribuan. Contoh `650000`.
- ID kendaraan dan kota: slug (mis. `zenix-hybrid`, `jakarta`). ID pemesanan: UUID.
- Pagination daftar: `page` (mulai 1) dan `limit` (default 20, maksimum 100).

> Catatan konsistensi: endpoint autentikasi yang sudah jalan mengembalikan `{ message, user }` tanpa pembungkus `data`. Endpoint rancangan memakai pembungkus `data`. Saat membangun endpoint rancangan, samakan format — idealnya seluruh API memakai satu bentuk respons konsisten (lihat [Bentuk respons](#bentuk-respons)).

## Skema database

Skema dibangun di PostgreSQL (lihat `db.js` dan migrasi `node-pg-migrate`). Tabel yang sudah ada ditandai **TERIMPLEMENTASI**; sisanya adalah rancangan yang dibuat saat membangun endpoint rancangan. Konvensi: tabel dan kolom memakai `snake_case`; kolom waktu memakai `timestamptz` (ISO 8601 dengan offset zona waktu); uang disimpan sebagai `integer` Rupiah tanpa desimal; id publik kendaraan/kota berupa `slug`.

### `daftar_akun` (TERIMPLEMENTASI)

Dibuat oleh migrasi `migrations/1792986649542_Tambah-table-daftar-akun.js`:

| Kolom | Tipe DB | Keterangan |
|---|---|---|
| `id` | serial (auto) | Primary key |
| `nama` | varchar(100) | Nama lengkap, wajib (`NOT NULL`) |
| `email` | varchar(100) | Unik, wajib (`UNIQUE`, `NOT NULL`) |
| `password_hash` | varchar(100) | Hash bcrypt, wajib (tidak pernah dikembalikan ke klien). Sebelumnya bernama `pw` |

#### Perluasan yang disarankan

Tabel di atas hanya menyimpan data login dasar. Untuk mendukung role admin, profil pelanggan, dan relasi ke `bookings`, tambahkan kolom berikut lewat migrasi baru (tidak mengubah kolom yang sudah ada):

| Kolom | Tipe DB | Keterangan |
|---|---|---|
| `role` | varchar(20) | `client` (default), `perental`, atau `admin`. Mengendalikan akses [endpoint admin](#endpoint-admin-rancangan). |
| `phone` | varchar(20) | Nomor telepon E.164, opsional |
| `created_at` | timestamptz | Default `now()` |
| `updated_at` | timestamptz | Diperbarui saat akun diubah |

### `vehicles`

Armada kendaraan. Kolom mengikuti [model Vehicle](#vehicle-armada). `id` internal adalah `serial`; `slug` adalah identifier publik yang dikembalikan API sebagai `id`.

| Kolom | Tipe DB | Keterangan |
|---|---|---|
| `id` | serial (auto) | Primary key internal |
| `slug` | varchar(60) | Unik, wajib. Public id, mis. `zenix-hybrid` |
| `name` | varchar(120) | Wajib |
| `category` | varchar(40) | Wajib. `City Car`, `Family SUV`, `MPV Premium`, `Mobil Listrik (EV)`, `Sewa Motor` |
| `type` | varchar(10) | Wajib. `car`, `motor`, `luxury` |
| `year` | varchar(10) | Tahun (string, sesuai frontend) |
| `badge` | varchar(20) | Label UI, mis. `HYBRID` |
| `badge_color` | varchar(20) | `emerald`, `purple`, `amber`, `blue` |
| `description` | text | Deskripsi kendaraan |
| `image` | text | URL HTTPS gambar utama |
| `fallback_image` | text | URL HTTPS gambar cadangan |
| `seats` | varchar(20) | Mis. `7 Kursi` |
| `transmission` | varchar(40) | Mis. `Matic (CVT)` |
| `fuel` | varchar(40) | `Hybrid`, `Full Listrik`, `Bensin`, `Termasuk Supir` |
| `price` | integer | Tarif per unit waktu, wajib. Rupiah tanpa desimal |
| `price_unit` | varchar(20) | `"/ hari"` atau `"/ 12 Jam"` |
| `rating` | numeric(2,1) | Mis. `4.9` |
| `trips` | integer | Jumlah penyewaan, default `0` |
| `supports_self` | boolean | Mendukung mode `self`, default `true` |
| `supports_driver` | boolean | Mendukung mode `driver`, default `true` |
| `active` | boolean | `false` = diarsipkan admin. Default `true` |
| `created_at` | timestamptz | Default `now()` |
| `updated_at` | timestamptz | Diperbarui saat data diubah |

Indeks: unik pada `slug`; biasa pada `(active)`, `(type)`, `(category)`.

### `locations`

Hub kota untuk pemilih lokasi. Kolom mengikuti [model Hub](#hub-lokasi). `id` adalah slug yang dipakai sebagai `cityId` di seluruh API.

| Kolom | Tipe DB | Keterangan |
|---|---|---|
| `id` | varchar(20) | Primary key. Slug, mis. `jakarta`, `dps`, `sub`, `yia`, `bdo` |
| `code` | varchar(40) | Nama tampilan, wajib. Mis. `Jakarta`, `Bali` |
| `name` | varchar(80) | Nama area, wajib. Mis. `Area pusat kota` |
| `status` | varchar(20) | Wajib. `24 Jam Ready` atau `06.00-23.00` |
| `city` | varchar(60) | Nama kota, wajib |
| `icon` | varchar(20) | `building`, `palmtree`, `landmark`, `train` |
| `color` | varchar(20) | `teal`, `purple`, `blue`, `indigo` |
| `latitude` | double precision | Lintang pusat perkiraan hub; dipakai Leaflet |
| `longitude` | double precision | Bujur pusat perkiraan hub; dipakai Leaflet |
| `sort_order` | integer | Urutan lokasi pada UI |
| `active` | boolean | Default `true` |
| `created_at` | timestamptz | Default `now()` |

### `vehicle_locations`

Relasi banyak-ke-banyak antara kendaraan dan hub. Menentukan di kota mana sebuah kendaraan tersedia dan berapa unit (`stock`) di hub tersebut. Mendukung filter `cityId` pada `GET /api/vehicles` dan pemeriksaan ketersediaan.

| Kolom | Tipe DB | Keterangan |
|---|---|---|
| `vehicle_id` | integer | FK → `vehicles(id)`, `ON DELETE CASCADE` |
| `location_id` | varchar(20) | FK → `locations(id)`, `ON DELETE CASCADE` |
| `stock` | integer | Jumlah unit di hub, default `1` |

Primary key: `(vehicle_id, location_id)`.

### `bookings`

Pemesanan. Mengikuti [model Booking](#booking-pemesanan). `id` adalah UUID; booking tamu diizinkan sehingga `account_id` boleh `NULL`.

| Kolom | Tipe DB | Keterangan |
|---|---|---|
| `id` | uuid | Primary key, `DEFAULT gen_random_uuid()` |
| `account_id` | integer | FK → `daftar_akun(id)`. `NULL` untuk booking tamu |
| `vehicle_id` | integer | FK → `vehicles(id)`, wajib |
| `location_id` | varchar(20) | FK → `locations(id)`. `cityId`, wajib |
| `rental_type` | varchar(10) | Wajib. `self` atau `driver` |
| `pickup_at` | timestamptz | Wajib |
| `return_at` | timestamptz | Wajib. Harus setelah `pickup_at` |
| `duration_days` | integer | Wajib. Dihitung server |
| `status` | varchar(30) | Wajib, default `pending_confirmation`. Lihat daftar status di bawah |
| `customer_name` | varchar(100) | Wajib |
| `customer_phone` | varchar(20) | Wajib. Format E.164 |
| `vehicle_subtotal` | integer | Default `0`. `price × duration_days` |
| `driver_subtotal` | integer | Default `0`. `200000 × duration_days` bila berlaku |
| `discount` | integer | Default `0` |
| `total` | integer | Wajib. `vehicle_subtotal + driver_subtotal − discount` |
| `currency` | varchar(3) | Default `IDR` |
| `access_token_hash` | varchar(64) | Hash SHA-256 kode akses booking tamu, wajib, unik (token asli tidak disimpan; hanya dikembalikan sekali saat booking dibuat dan diterima lewat header `X-Booking-Token`) |
| `idempotency_key` | varchar(100) | Unik. Mencegah pembuatan booking ganda |
| `cancel_reason` | text | Diisi saat pembatalan |
| `created_at` | timestamptz | Default `now()` |
| `updated_at` | timestamptz | Diperbarui saat status berubah |

Constraint:
- `CHECK (return_at > pickup_at)`
- `CHECK (total = vehicle_subtotal + driver_subtotal - discount)`
- `UNIQUE (idempotency_key)`
- `UNIQUE (access_token_hash)`
- `UNIQUE (idempotency_scope, idempotency_key)` parsial: Idempotency-Key (16–100 karakter) terikat akun login/IP tamu

Status booking: `pending_confirmation`, `confirmed`, `ongoing`, `completed`, `cancelled`, `rejected` (lihat [model Booking](#booking-pemesanan) untuk transisi).

Indeks: biasa pada `(status)`, `(vehicle_id, pickup_at, return_at)`, `(account_id)`, `(location_id)`.

### ~~`vehicle_availability_locks`~~ (DIHAPUS)

Tabel ini dihapus oleh migrasi `1797000000000_revisi-struktur-relasi.js`. Relasinya 1:1 dengan `bookings` dan seluruh isinya dapat diturunkan dari `bookings`, sehingga tabel terpisah hanya menambah risiko data tidak sinkron. Ketersediaan kini dihitung dari `bookings` berstatus `pending_confirmation`, `confirmed`, atau `ongoing` yang rentang waktunya tumpang tindih; jumlahnya dibatasi `vehicle_locations.stock` di dalam transaksi (baris `vehicle_locations` di-lock `FOR UPDATE`). Partial index `bookings_active_availability_idx` mempercepat pengecekan ini.

### `admin_audit_log`

Catatan aksi admin untuk seluruh perubahan via [endpoint admin](#endpoint-admin-rancangan). Setiap aksi mencatat actor, entitas, dan transisi status.

| Kolom | Tipe DB | Keterangan |
|---|---|---|
| `id` | bigserial (auto) | Primary key |
| `actor_id` | integer | FK → `daftar_akun(id)`. Admin pelaku aksi |
| `action` | varchar(40) | Wajib. `create`, `update`, `delete`, `status_change` |
| `entity` | varchar(40) | Wajib. `vehicle`, `booking`, `customer` |
| `entity_id` | varchar(80) | Id baris yang terdampak (slug/uuid/id) |
| `from_status` | varchar(40) | Status sebelum perubahan |
| `to_status` | varchar(40) | Status setelah perubahan |
| `metadata` | jsonb | Data tambahan (ringkasan perubahan), bebas |
| `created_at` | timestamptz | Default `now()` |

Indeks: biasa pada `(entity, entity_id)`, `(actor_id)`, `(created_at)`.

### `refresh_tokens`

Refresh token JWT yang diterbitkan untuk tiap akun, disimpan untuk mendukung pencabutan dan rotasi. Lihat [JWT](#autentikasi-jwt-dan-hashing-password-rancangan).

| Kolom | Tipe DB | Keterangan |
|---|---|---|
| `jti` | uuid | Primary key. Id unik refresh token (klaim `jti` JWT) |
| `account_id` | integer | FK → `daftar_akun(id)`, `ON DELETE CASCADE` |
| `token_version` | integer | Versi `token_version` akun saat diterbitkan; cocokkan saat verifikasi |
| `expires_at` | timestamptz | Kedaluwarsa (mis. `now() + 7 hari`) |
| `revoked_at` | timestamptz | `NULL` = aktif; diisi saat logout/pencabutan |
| `replaced_by` | uuid | `jti` pengganti saat rotasi (opsional) |
| `user_agent` | text | User-Agent saat login (jejak perangkat, opsional) |
| `ip` | inet | IP saat diterbitkan (opsional) |
| `created_at` | timestamptz | Default `now()` |

Indeks: biasa pada `(account_id)`, `(expires_at)`; `jti` sudah PK.

### Ringkasan relasi

Lihat `backend/DATABASE.md` untuk ERD lengkap.

```text
daftar_akun (id) ──┬──< bookings.account_id          (1:N, SET NULL; NULL = booking tamu)
                   └──< vehicles.owner_id            (1:N, SET NULL; pemilik kendaraan / perental)

vehicles (id)  ──< vehicle_locations.vehicle_id  >── locations (id)      (N:M, atribut: stock)

vehicle_locations (vehicle_id, location_id) ──< bookings (vehicle_id, location_id)   (1:N, FK komposit)
```

## Bentuk respons

### Respons sukses (endpoint rancangan)

Objek tunggal:

```json
{ "data": { } }
```

Daftar dengan pagination:

```json
{
  "data": [],
  "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
}
```

### Respons error (endpoint rancangan)

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid.",
    "details": [{ "field": "pickupAt", "message": "Waktu penjemputan wajib diisi." }]
  }
}
```

### Respons endpoint terimplementasi (autentikasi)

Endpoint `register` dan `login` yang sudah jalan **tidak** memakai format di atas. Lihat [Autentikasi](#autentikasi-terimplementasi) untuk bentuk persisnya (`{ "message": "...", "user": {...} }`).

### Kode HTTP umum

| Kode | Arti |
|---|---|
| `200` | Berhasil |
| `201` | Dibuat |
| `204` | Berhasil tanpa body |
| `400` | Format/parameter salah |
| `401` | Belum terautentikasi / kredensial salah |
| `403` | Tidak berwenang |
| `404` | Tidak ditemukan |
| `409` | Konflik (email terdaftar, kendaraan sudah dipesan) |
| `422` | Validasi gagal |
| `429` | Terlalu banyak permintaan |
| `500` | Kesalahan server |

## Model resource

### Akun (User)

Bentuk publik yang dikembalikan API (sesuai tabel `daftar_akun`):

```json
{ "id": 1, "nama": "Alexander Pratama", "email": "alex@example.com" }
```

### Vehicle (armada)

Berdasarkan data statis `../src/data/fleetData.js`. Field ditulis persis seperti yang dipakai frontend.

```json
{
  "id": "zenix-hybrid",
  "name": "Toyota Innova Zenix Hybrid",
  "category": "MPV Premium",
  "type": "car",
  "year": "2024",
  "badge": "HYBRID",
  "badgeColor": "emerald",
  "description": "MPV nyaman untuk perjalanan keluarga & dinas bisnis",
  "image": "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=800&q=80",
  "fallbackImage": "https://images.unsplash.com/photo-1583121274602-3e2820c69888?auto=format&fit=crop&w=800&q=80",
  "seats": "7 Kursi",
  "transmission": "Matic (CVT)",
  "fuel": "Hybrid",
  "price": 650000,
  "priceUnit": "/ hari",
  "rating": 4.9,
  "trips": 184
}
```

Aturan field:

- `type`: `car`, `motor`, atau `luxury`. Tipe `luxury` (mis. Toyota Alphard) ditampilkan bersama mobil; backend harus mengembalikan `car` **dan** `luxury` saat klien meminta `type=car`.
- `category`: salah satu dari `City Car`, `Family SUV`, `MPV Premium`, `Mobil Listrik (EV)`, `Sewa Motor`. `Semua` hanya filter UI, bukan kategori data.
- `priceUnit`: `"/ hari"` atau `"/ 12 Jam"`.
- `year`, `seats`, `transmission`: string (sesuai data frontend saat ini).
- `badgeColor`: `emerald`, `purple`, `amber`, `blue` (untuk styling UI).
- `fuel`: bebas string, mis. `Hybrid`, `Full Listrik`, `Bensin`, `Termasuk Supir`. Nilai `Termasuk Supir` berarti sopir sudah termasuk tarif — jangan tambahkan tarif supir.
- `image` / `fallbackImage`: URL HTTPS (CDN/object storage di produksi, bukan base64).

### Hub (lokasi)

Berdasarkan `../src/data/hubsData.js`:

```json
{
  "id": "jakarta",
  "code": "Jakarta",
  "name": "Area pusat kota",
  "status": "24 Jam Ready",
  "city": "Jakarta",
  "icon": "building",
  "color": "teal"
}
```

Aturan field:

- `id`: slug. Hub saat ini: `jakarta`, `dps` (Bali), `sub` (Surabaya), `yia` (Yogyakarta), `bdo` (Bandung).
- `code`: nama tampilan (mis. `Jakarta`, `Bali`, `Surabaya`, `Yogyakarta`, `Bandung`).
- `status`: `24 Jam Ready` atau `06.00-23.00`.
- `icon`: `building`, `palmtree`, `landmark`, `train` (UI).
- `color`: `teal`, `purple`, `blue`, `indigo` (UI).

### Booking (pemesanan)

Rancangan resource pemesanan.

```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "status": "pending_confirmation",
  "vehicle": { "id": "zenix-hybrid", "name": "Toyota Innova Zenix Hybrid" },
  "customer": { "name": "Alexander Pratama", "phone": "+6281234567890" },
  "cityId": "jakarta",
  "rentalType": "driver",
  "pickupAt": "2026-10-15T09:00:00+07:00",
  "returnAt": "2026-10-17T09:00:00+07:00",
  "durationDays": 2,
  "priceBreakdown": {
    "vehicleSubtotal": 1300000,
    "driverSubtotal": 400000,
    "discount": 0,
    "total": 1700000,
    "currency": "IDR"
  },
  "createdAt": "2026-10-12T08:00:00+07:00"
}
```

Status: `pending_confirmation`, `confirmed`, `ongoing`, `completed`, `cancelled`, `rejected`, `expired`.

Booking `pending_confirmation` yang belum dibayar hanya menahan stok
120 menit (`BOOKING_PENDING_TTL_MINUTES`, dikembalikan sebagai
`pendingExpiresAt` bersama `paymentStatus`/`paymentVerified`), lalu
menjadi `expired` dan stok terlepas. Batas pending aktif: 3 per akun,
5 per IP (`429 TOO_MANY_PENDING_BOOKINGS`).

Pembayaran manual admin (`PATCH /api/admin/bookings/:id/payment`) adalah
state machine teraudit di tabel `payments`: `unpaid → paid → refunded`
dengan metode + referensi (kecuali tunai), jumlah lunas penuh, `paidAt`,
dan pelaku admin. `paid` pada booking `cancelled`/`rejected`/`expired`
ditolak; refund hanya dari `paid` setelah booking batal/selesai;
`ongoing`/`completed` wajib lunas. `paidRevenue`/`summary.paid` hanya
menghitung pembayaran terverifikasi pada booking tidak batal — paid lama
hasil penandaan migrasi 1798 berstatus belum terverifikasi dan dilaporkan
terpisah. Laporan transaksi berpaginasi (`page`/`limit`, `meta.truncated`)
dengan summary atas seluruh filter. Aturan lengkap:
`docs/PEMBAYARAN-DAN-EXPIRY.md`.

Aturan tarif supir (sesuai logika `../src/components/BookingModal.jsx`):
- Tarif supir Rp200.000/hari hanya ditambahkan bila `type !== 'motor'`, opsi supir dipilih (`rentalType: 'driver'`), dan `fuel !== 'Termasuk Supir'`.
- Untuk kendaraan dengan `fuel: 'Termasuk Supir'` (mis. Alphard) atau `type: 'motor'`, tidak ada biaya supir tambahan.
- Tarif dan total final dihitung server; jangan percaya harga dari klien.

## Autentikasi (TERIMPLEMENTASI)

Endpoint sesi ada di `backend/routes/auth.js` dan dipasang dari `backend/server.js`. Login membuat sesi server-side di PostgreSQL; browser hanya menerima cookie `HttpOnly`. JWT pada bagian berikut tetap rancangan dan tidak dipakai oleh implementasi ini.

### `POST /api/register`

Mendaftarkan akun baru ke tabel `daftar_akun` (role `client`). Password di-hash dengan bcrypt (10 rounds). Akun baru **belum terverifikasi**: backend membuat token verifikasi (hash SHA-256 di `auth_tokens`, berlaku 24 jam, sekali pakai) dan mengirim tautan `APP_BASE_URL/?verifyToken=...` lewat SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`). Tanpa SMTP, tautan hanya ditulis ke log server di development; di production email tidak terkirim dan respons memuat `emailDelivery: "unconfigured"`.

Request:

```json
{ "nama": "Alexander Pratama", "email": "alex@example.com", "password": "rahasia123" }
```

Validasi server:
- `nama`, `email`, `password` wajib diisi (string, tidak kosong).
- `nama` dan `email` maksimal 100 karakter.
- `email` harus format email valid (`^[^\s@]+@[^\s@]+\.[^\s@]+$`), dinormalisasi ke huruf kecil.
- `password` minimal 8 karakter, maksimal 72 byte (batas input bcrypt).

Respons `201`:

```json
{
  "message": "Registrasi berhasil. Periksa email Anda dan klik tautan verifikasi sebelum login.",
  "user": { "id": 1, "nama": "Alexander Pratama", "email": "alex@example.com", "role": "client", "accountStatus": "active", "emailVerified": false },
  "emailDelivery": "smtp"
}
```

Error:
- `400` — field kosong / format email salah / password tidak valid: `{ "message": "..." }`
- `409` — email sudah terdaftar: `{ "message": "Email sudah terdaftar." }`
- `500` — kesalahan server: `{ "message": "Terjadi kesalahan pada server." }`

Akun yang sudah ada sebelum migrasi verifikasi email dianggap terverifikasi (grandfather), termasuk akun admin bawaan.

### `POST /api/verify-email`, `POST /api/resend-verification`

`POST /api/verify-email` dengan `{ "token": "..." }` menandai email terverifikasi; token salah/kedaluwarsa/sudah dipakai → `400` kode `INVALID_TOKEN`. `POST /api/resend-verification` dengan `{ "email": "..." }` selalu menjawab `200` generik (anti-enumerasi) dan hanya benar-benar mengirim bila akun ada, belum terverifikasi, dan tidak suspended; dibatasi 5/jam per IP+email. Token lama dibatalkan setiap token baru diterbitkan.

### `POST /api/forgot-password`, `POST /api/reset-password`

`POST /api/forgot-password` dengan `{ "email": "..." }` selalu menjawab `200` generik; bila akun ada dan tidak suspended, tautan `APP_BASE_URL/?resetToken=...` (berlaku 1 jam, sekali pakai, hash di DB) dikirim lewat SMTP. `POST /api/reset-password` dengan `{ "token": "...", "newPassword": "..." }` mengganti password, menandai email terverifikasi, dan mengeluarkan semua sesi akun tersebut. Token tidak valid → `400` kode `INVALID_TOKEN`.

### `POST /api/login`

Login dengan email dan password.

Request:

```json
{ "email": "alex@example.com", "password": "rahasia123" }
```

Validasi server:
- `email` dan `password` wajib diisi. Email dinormalisasi ke huruf kecil.

Respons `200` dan cookie sesi `rentgo.sid`:

```json
{
  "message": "Login berhasil.",
  "user": { "id": 1, "nama": "Alexander Pratama", "email": "alex@example.com", "role": "client", "accountStatus": "active", "emailVerified": true }
}
```

Error:
- `400` — field kosong: `{ "message": "Email dan password wajib diisi." }`
- `401` — email/password salah: `{ "message": "Email atau password salah." }`
- `403` kode `EMAIL_NOT_VERIFIED` — email belum terverifikasi.
- `403` kode `ACCOUNT_SUSPENDED` — akun dinonaktifkan admin.
- `500` — kesalahan server: `{ "message": "Terjadi kesalahan pada server." }`

Akun admin bawaan `admin`/`admin` (migrasi 1799) tetap bisa login dan memakai API apa adanya, di lokal maupun production, sesuai keputusan pemilik: tidak ada pemaksaan ganti password atau penolakan `PASSWORD_CHANGE_REQUIRED`.

### `POST /api/change-password`

Butuh sesi login; bersifat sukarela (tidak ada pemaksaan ganti password, termasuk untuk akun bawaan `admin/admin`). Body `{ "currentPassword": "...", "newPassword": "..." }` (password baru minimal 8 karakter dan harus berbeda). Sesi perangkat lain dikeluarkan; sesi ini dipertahankan dengan ID sesi baru. Password saat ini salah → `401` kode `WRONG_CURRENT_PASSWORD`.

### `GET /api/me`, `POST /api/logout`

`GET /api/me` memvalidasi sesi dan mengembalikan `{ "user": { ... } }` seperti respons login. Tanpa sesi yang valid, respons `401`. `POST /api/logout` menghancurkan sesi di server dan menghapus cookie; respons `204`.

Semua endpoint berbasis sesi harus dipanggil browser dengan `credentials: "include"`. Atur `SESSION_SECRET`, `FRONTEND_ORIGIN`, `SESSION_SAME_SITE`, dan `SESSION_COOKIE_SECURE` pada environment backend.

Akun admin bawaan `admin/admin` tetap dipakai apa adanya (keputusan pemilik). Bila operator ingin akun admin tambahan, jangan ubah role lewat SQL manual: jalankan `npm run provision-admin` dari folder `backend` dengan `ADMIN_EMAIL` (email lain, bukan `admin`) dan `ADMIN_PASSWORD` (minimal 12 karakter) dari environment sementara/secret manager operator. Script hanya membuat/memperbarui akun admin tambahan tersebut dan tidak menonaktifkan atau mengubah akun bawaan. Pendaftaran publik tidak menerima nilai role dari klien.

### `GET /` (health check)

Tes server dan koneksi database. Respons `200` teks `"Backend Rent-Go aktif dan PostgreSQL terhubung!"`; `500` teks jika database gagal.

## Autentikasi JWT dan hashing password (RANCANGAN)

Endpoint `/api/register` dan `/api/login` sudah jalan; password sudah di-hash bcrypt tetapi **belum ada token/sesi** — login hanya mengembalikan data user dan frontend menyimpan `isLoggedIn` di memori. Rancangan berikut menambahkan **JWT** (access + refresh token) dan memperketat kebijakan hashing/password. Status register/login tetap TERIMPLEMENTASI; perubahan terkait token di sini adalah RANCANGAN.

### Hashing password

| Aspek | Kebijakan |
|---|---|
| Algoritma | `bcrypt` (sudah dipakai `/api/register`) |
| Cost factor | 10 rounds (sama dengan implementasi saat ini) |
| Verifikasi | `bcrypt.compare(plain, hash)` saat login; jangan bandingkan string plain |
| Penyimpanan | Hanya hash di kolom `daftar_akun.password_hash`; tidak pernah dikembalikan ke klien; tidak dicatat ke log |
| Input password | Panjang 8–72 byte (min 8 kekuatan, max 72 batas input bcrypt). Disarankan mengandung huruf dan angka |
| Ganti password | Endpoint `POST /api/auth/password` (butuh access token). Hash ulang dengan bcrypt 10, perbarui `daftar_akun.password_hash`, naikkan `token_version`, isi `password_changed_at`, cabut semua `refresh_tokens` akun |
| Reset password | `POST /api/auth/password/reset` mengirim email berisi token reset. Token disimpan **hashed** + kedaluwarsa pendek (mis. 30 menit) + sekali pakai. `POST /api/auth/password/reset/confirm` untuk menetapkan password baru |

### JWT (JSON Web Token)

Dua token diterbitkan saat login:

| Token | Umur | Penyimpanan | Kegunaan |
|---|---|---|---|
| Access token | Pendek (mis. 15 menit) | Memori aplikasi (state React), dikirim via header `Authorization: Bearer` | Mengakses endpoint privat |
| Refresh token | Panjang (mis. 7 hari) | Cookie `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api/auth` | Meminta access token baru |

Catatan:
- Access token **tidak** disimpan di `localStorage` (rentan XSS); simpan di memori aplikasi.
- Refresh token via cookie `HttpOnly` sehingga tidak dapat diakses JavaScript.
- Saat logout, tandai refresh token `revoked_at` dan hapus cookie.

Algoritma tanda tangan:
- `HS256` dengan `JWT_SECRET` dari environment (minimal 32 byte acak). Rotasi secret berkala; rotasi membatalkan seluruh access token.
- Skala besar boleh `RS256` dengan pasangan kunci publik/privat.

Klaim access token:

```json
{
  "sub": 1,
  "email": "alex@example.com",
  "role": "customer",
  "ver": 0,
  "iat": 1731387600,
  "exp": 1731388500
}
```

Klaim refresh token:

```json
{ "sub": 1, "jti": "3fa85f64-5717-4562-b3fc-2c963f66afa6", "ver": 0, "iat": 1731387600, "exp": 1731992400 }
```

- `sub`: id akun (`daftar_akun.id`).
- `role`: `customer` atau `admin` — mengendalikan [endpoint admin](#endpoint-admin-rancangan).
- `ver`: `token_version` akun; middleware mencocokkan dengan nilai di DB untuk membatalkan token lama saat ganti/reset password.
- `jti`: id unik refresh token; dicocokkan dengan baris di tabel `refresh_tokens`.

### Endpoint

#### `POST /api/login` (perluasan TERIMPLEMENTASI)

Request sama dengan implementasi saat ini. Rancangan menambahkan penerbitan token. Respons `200`:

```json
{
  "message": "Login berhasil.",
  "user": { "id": 1, "nama": "Alexander Pratama", "email": "alex@example.com", "role": "customer" },
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "expiresIn": 900
}
```

Refresh token di-set via cookie `HttpOnly` (`Set-Cookie: refresh=...; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=604800`).

Perubahan keamanan:
- Gabungkan `404` dan `401` menjadi satu respons `401` "Email atau password salah." agar tidak membocorkan apakah email terdaftar.
- Rate limit per IP (mis. 5 upaya/menit).

#### `POST /api/auth/refresh`

Body kosong; refresh token diambil dari cookie. Validasi: token valid, belum kedaluwarsa, `jti` ada di `refresh_tokens` dengan `revoked_at IS NULL`, dan `ver` cocok `token_version` akun. Respons `200`:

```json
{ "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...", "expiresIn": 900 }
```

Disarankan rotasi refresh token: tandai token lama `revoked_at` dan terbitkan token baru (`replaced_by`). Error `401`: `invalid_refresh_token` / `expired_refresh_token`.

#### `POST /api/auth/logout`

Memakai access token (header) atau cukup cookie refresh. Mencabut refresh token aktif (`revoked_at = now()`) dan menghapus cookie. Respons `204`.

#### `POST /api/auth/verify`

Validasi access token di header. Respons `200`:

```json
{ "data": { "userId": 1, "role": "customer" } }
```

`401` jika token tidak valid/kedaluwarsa. Dipakai frontend untuk memastikan sesi setelah reload.

#### `POST /api/auth/password` (ganti password)

Header access token wajib. Request:

```json
{ "currentPassword": "rahasia123", "newPassword": "rahasiaBaru123" }
```

Verifikasi `currentPassword` via `bcrypt.compare`; hash `newPassword` (bcrypt 10); perbarui `daftar_akun.password_hash`, naikkan `token_version`, isi `password_changed_at`, cabut semua `refresh_tokens` akun. Respons `200` `{ "message": "Password berhasil diubah." }`. `401` jika `currentPassword` salah; `422` jika `newPassword` tidak memenuhi aturan panjang.

#### `POST /api/auth/password/reset` (minta reset)

Request: `{ "email": "alex@example.com" }`. Selalu respons `204` terlepas dari ada/tidaknya email (jangan membocorkan keberadaan akun). Jika akun ada, simpan token reset **hashed** dengan kedaluwarsa 30 menit lalu kirim email berisi tautan reset.

#### `POST /api/auth/password/reset/confirm`

Request: `{ "token": "...", "newPassword": "rahasiaBaru123" }`. Validasi token (hashed, belum kedaluwarsa, belum dipakai); hash password baru; perbarui akun; naikkan `token_version`; tandai token reset terpakai. Respons `200` `{ "message": "Password berhasil direset." }`. `401`/`410` jika token tidak valid/kedaluwarsa.

### Middleware otorisasi

- `requireAuth`: verifikasi `Authorization: Bearer <accessToken>` — cek signature, `exp`, dan `ver` vs `token_version` di DB (boleh cache singkat). Tolak dengan `401` bila gagal.
- `requireRole('admin')`: lanjutan setelah `requireAuth`; cek `role === 'admin'`; tolak dengan `403` bila bukan.

Respons `401` standar (endpoint privat memakai pembungkus [Bentuk respons](#bentuk-respons)):

```json
{ "error": { "code": "invalid_token", "message": "Token tidak valid atau kedaluwarsa." } }
```

Kode error autentikasi: `invalid_token`, `expired_token`, `invalid_refresh_token`, `expired_refresh_token`.

## Lokasi hub (TERIMPLEMENTASI)

### `GET /api/locations`

Daftar hub kota untuk pemilih lokasi. Menggantikan data statis `../src/data/hubsData.js`.

Respons `200`:

```json
{
  "data": [
    { "id": "jakarta", "code": "Jakarta", "name": "Area pusat kota", "status": "24 Jam Ready", "city": "Jakarta", "icon": "building", "color": "teal" },
    { "id": "dps", "code": "Bali", "name": "Kuta dan Denpasar", "status": "24 Jam Ready", "city": "Bali", "icon": "palmtree", "color": "purple" },
    { "id": "sub", "code": "Surabaya", "name": "Area pusat kota", "status": "06.00-23.00", "city": "Surabaya", "icon": "building", "color": "blue" },
    { "id": "yia", "code": "Yogyakarta", "name": "Malioboro dan sekitarnya", "status": "24 Jam Ready", "city": "Yogyakarta", "icon": "landmark", "color": "indigo" },
    { "id": "bdo", "code": "Bandung", "name": "Area pusat kota", "status": "24 Jam Ready", "city": "Bandung", "icon": "train", "color": "purple" }
  ]
}
```

### `GET /api/locations/{locationId}/map`

Mengembalikan koordinat pusat kota yang disimpan pada tabel `locations`, URL tile OpenStreetMap, dan tautan OpenStreetMap. Frontend memakai koordinat ini untuk menampilkan Leaflet map.

Contoh: `GET /api/locations/jakarta/map`

Respons `200`:

```json
{
  "data": {
    "location": { "id": "jakarta", "city": "Jakarta" },
    "map": {
      "latitude": -6.2088,
      "longitude": 106.8456,
      "tileUrl": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      "openStreetMapUrl": "https://www.openstreetmap.org/?mlat=-6.2088&mlon=106.8456#map=13/-6.2088/106.8456",
      "approximate": true
    }
  }
}
```

Koordinat ini menunjukkan area umum kota, bukan alamat cabang atau titik serah-terima yang presisi. Kolom `latitude` dan `longitude` di tabel `locations` diisi lewat migrasi koordinat dan `backend/seed/locations.json`. Tidak diperlukan API key untuk peta. Leaflet menampilkan tile OSM dengan atribusi kontributor OpenStreetMap. Tile publik OSM mengikuti [Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/); aplikasi tidak boleh melakukan prefetch atau unduhan tile massal.

## Armada kendaraan (RANCANGAN)

Menggantikan data statis `../src/data/fleetData.js` dan filter di `../src/App.jsx`.

### `GET /api/vehicles`

Daftar armada, pencarian, filter, dan ketersediaan. Query opsional:

| Parameter | Tipe | Keterangan |
|---|---|---|
| `q` | string | Cari `name`, `description`, `category`, `fuel` (sesuai logika filter `App.jsx`) |
| `type` | `car\|motor\|luxury` | Jenis kendaraan. Catatan: tab UI `Mobil` menampilkan `car` **dan** `luxury`; kembalikan keduanya saat `type=car`. |
| `category` | string | Kategori persis. `Semua` tidak dikirim. |
| `cityId` | string | Filter kota (slug hub) |
| `rentalType` | `self\|driver` | Mode sewa |
| `pickupAt`, `returnAt` | datetime | Jika keduanya ada, hanya unit yang tersedia pada rentang itu |
| `page`, `limit` | integer | Pagination |

Contoh: `GET /api/vehicles?type=car&cityId=jakarta&pickupAt=2026-10-15T09%3A00%3A00%2B07%3A00&returnAt=2026-10-17T09%3A00%3A00%2B07%3A00`.

Respons `200`: bentuk daftar standar dengan elemen `Vehicle`. `404` jika `cityId` tidak ditemukan.

### `GET /api/vehicles/{vehicleId}`

Detail kendaraan. `200` mengembalikan `{ "data": Vehicle }`; `404` jika ID tidak ada.

### `GET /api/vehicles/{vehicleId}/availability`

Query wajib: `cityId`, `pickupAt`, `returnAt`; opsional `rentalType`. Respons `200`:

```json
{
  "data": {
    "available": true,
    "vehicleId": "zenix-hybrid",
    "cityId": "jakarta",
    "pickupAt": "2026-10-15T09:00:00+07:00",
    "returnAt": "2026-10-17T09:00:00+07:00"
  }
}
```

## Pemesanan (RANCANGAN)

Menggantikan simulasi di `../src/components/BookingModal.jsx`. Saat ini login tidak wajib untuk pemesanan; backend boleh membuat booking tamu.

### `POST /api/bookings/quote`

Validasi ketersediaan dan hitung harga sebelum konfirmasi.

Request:

```json
{
  "vehicleId": "zenix-hybrid",
  "cityId": "jakarta",
  "rentalType": "driver",
  "pickupAt": "2026-10-15T09:00:00+07:00",
  "returnAt": "2026-10-17T09:00:00+07:00"
}
```

Respons `200`:

```json
{
  "data": {
    "available": true,
    "durationDays": 2,
    "priceBreakdown": {
      "vehicleSubtotal": 1300000,
      "driverSubtotal": 400000,
      "discount": 0,
      "total": 1700000,
      "currency": "IDR"
    },
    "expiresAt": "2026-10-12T08:10:00+07:00"
  }
}
```

Respons `409` jika unit tidak tersedia. Quote berumur pendek; harga final dihitung ulang saat membuat booking.

### `POST /api/bookings`

Buat permintaan pemesanan. Gunakan header `Idempotency-Key` agar pengulangan permintaan tidak membuat booking ganda.

Request:

```json
{
  "vehicleId": "zenix-hybrid",
  "cityId": "jakarta",
  "rentalType": "driver",
  "pickupAt": "2026-10-15T09:00:00+07:00",
  "returnAt": "2026-10-17T09:00:00+07:00",
  "customer": { "name": "Alexander Pratama", "phone": "+6281234567890" }
}
```

Validasi: semua field wajib; `returnAt` harus setelah `pickupAt`; kendaraan dan kota harus aktif; mode rental harus didukung kendaraan; telepon harus nomor yang dapat dihubungi (format E.164). Jangan menerima harga dari klien sebagai sumber kebenaran.

Respons `201` mengembalikan Booking status `pending_confirmation`; `409` jika kendaraan baru saja dipesan orang lain.

### `GET /api/bookings/{bookingId}`

Lihat status booking tamu dengan token akses booking (mis. token acak yang dikirim saat booking) atau autentikasi pemilik. `200` mengembalikan `{ "data": Booking }`; `404` untuk booking/token yang tidak cocok.

### `POST /api/bookings/{bookingId}/cancel`

Batalkan permintaan booking. Request opsional `{"reason":"Perubahan jadwal"}`. `200` mengembalikan booking terbaru. `409` jika status tidak bisa dibatalkan atau jangka gratis pembatalan (s/d 24 jam, sesuai UI) sudah lewat.

## Endpoint admin (RANCANGAN)

Memerlukan role `admin`; belum ada dashboard admin pada frontend. Sesuai README: admin mengelola data kendaraan, pelanggan, pemesanan, dan memantau statistik via dashboard.

- `GET /api/admin/dashboard?from=&to=` — ringkasan pemesanan, pendapatan, utilisasi, dan aktivitas.
- `GET /api/admin/vehicles` — daftar armada termasuk unit nonaktif.
- `POST /api/admin/vehicles` — tambah kendaraan; `201`.
- `PATCH /api/admin/vehicles/{vehicleId}` — ubah data/tarif/status kendaraan; `200`.
- `DELETE /api/admin/vehicles/{vehicleId}` — arsipkan kendaraan; `204`; jangan hapus kendaraan yang punya riwayat booking.
- `POST /api/admin/vehicles/{vehicleId}/image-upload` — buat URL upload bertanda tangan; setelah unggah, simpan metadata foto ke kendaraan.
- `GET /api/admin/bookings?status=&from=&to=&page=&limit=` — daftar pemesanan.
- `PATCH /api/admin/bookings/{bookingId}` — ubah status ke transisi yang diizinkan, mis. `pending_confirmation` → `confirmed` atau `rejected`.
- `GET /api/admin/customers?page=&limit=` — daftar pelanggan.

Semua aksi admin harus mencatat actor, waktu, dan perubahan status untuk audit (lihat [Skema database](#skema-database) — `admin_audit_log`).

## Keamanan dan aturan implementasi

- Validasi input dan otorisasi dilakukan server; jangan percaya tarif, total, role, atau status dari browser.
- Password disimpan sebagai hash bcrypt 10 rounds (sudah diterapkan di `/api/register`); verifikasi memakai `bcrypt.compare`; tidak pernah dikembalikan ke klien atau dicatat ke log. Aturan input 8–72 byte.
- Autentikasi token memakai JWT: access token jangka pendek (mis. 15 menit) di memori klien + refresh token jangka panjang (mis. 7 hari) di cookie `HttpOnly`/`Secure`/`SameSite=Lax`. Lihat [Autentikasi JWT](#autentikasi-jwt-dan-hashing-password-rancangan).
- `JWT_SECRET` minimal 32 byte acak dari environment; rotasi berkala. Pembatalan token via `token_version` (ganti/reset password) dan `revoked_at` pada `refresh_tokens` (logout).
- Gunakan HTTPS, rate limit login, dan pesan kredensial gagal yang tidak membocorkan akun ("Email atau password salah.").
- Lindungi endpoint admin dengan role-based access control. Batasi akses data pribadi dan jangan mencatat password/token/nomor telepon penuh ke log.
- Booking dan penguncian rentang ketersediaan dibuat atomik (transaksi DB) untuk mencegah double booking.
- Nomor telepon disimpan dalam format E.164; tanggal dikirim ISO 8601 dengan offset zona waktu.
- Gambar kendaraan dilayani via URL HTTPS CDN/object storage, bukan payload base64.

## Status implementasi

| Endpoint | Status |
|---|---|
| `GET /` (health check) | Terimplementasi |
| `POST /api/register` | Terimplementasi |
| `POST /api/login` | Terimplementasi |
| `GET /api/me` | Terimplementasi |
| `POST /api/logout` | Terimplementasi |
| `POST /api/auth/refresh` | Rancangan |
| `POST /api/auth/logout` | Rancangan |
| `POST /api/auth/verify` | Rancangan |
| `POST /api/auth/password` (ganti password) | Rancangan |
| `POST /api/auth/password/reset` | Rancangan |
| `POST /api/auth/password/reset/confirm` | Rancangan |
| `GET /api/locations` | Terimplementasi |
| `GET /api/locations/{locationId}/map` | Terimplementasi |
| `GET /api/vehicles` | Terimplementasi |
| `GET /api/vehicles/{id}` | Terimplementasi |
| `GET /api/vehicles/{id}/availability` | Terimplementasi |
| `POST /api/bookings/quote` | Terimplementasi |
| `POST /api/bookings` | Terimplementasi |
| `GET /api/bookings/mine` (role client) | Terimplementasi |
| `GET /api/bookings/{id}` | Terimplementasi |
| `POST /api/bookings/{id}/cancel` | Terimplementasi |
| `GET /api/admin/dashboard` | Terimplementasi |
| `GET /api/admin/users` | Terimplementasi |
| `PATCH /api/admin/users/{id}/role` | Terimplementasi |
| `GET /api/admin/bookings` | Terimplementasi |

## Catatan implementasi booking

- `POST /api/bookings` mengembalikan field tambahan `accessToken` (hanya pada respons pembuatan). Simpan bersama `id`; `GET /api/bookings/{id}` dan `POST /api/bookings/{id}/cancel` memerlukan token itu lewat header `X-Booking-Token` (atau query `?token=`). Token salah atau booking tidak ada -> `404`.
- `Idempotency-Key` opsional. Key yang sama dengan payload sama mengembalikan booking awal; payload berbeda -> `409 IDEMPOTENCY_KEY_REUSED`.
- Tanggal tanpa offset (mis. dari `datetime-local`) dianggap WIB (`+07:00`). Respons selalu memakai `+07:00`.
- Nomor telepon dinormalisasi ke E.164 (`0812...` -> `+62812...`).
- Ketersediaan: jumlah lock aktif yang tumpang tindih harus < `vehicle_locations.stock`; dicek di dalam transaksi dengan `FOR UPDATE`. Constraint eksklusi GiST tidak dipakai karena bertentangan dengan `stock > 1`.
- Kode error: `VALIDATION_ERROR` (422), `VEHICLE_NOT_FOUND`/`LOCATION_NOT_FOUND`/`BOOKING_NOT_FOUND` (404), `VEHICLE_UNAVAILABLE`, `BOOKING_NOT_CANCELLABLE`, `CANCELLATION_WINDOW_PASSED`, `IDEMPOTENCY_KEY_REUSED` (409).
- Autentikasi memakai sesi PostgreSQL dan cookie `HttpOnly`; rancangan JWT di bagian atas belum diterapkan.
- Seluruh `/api/admin/*` di atas memerlukan role `admin`. Pendaftaran publik selalu membuat role `client`; perubahan role dilakukan melalui endpoint admin.
- Jalankan migrasi sesi dan role dengan `cd backend` lalu `npm run migrate-up`. File `backend/.env` perlu memiliki `DATABASE_URL` yang valid.
