# API Contract — Backend Rent-Go (SRK)

Dokumen kanonis kontrak REST API Rent-Go. **Seluruh endpoint di dokumen
ini sudah terimplementasi** di branch `feat/perbarui-fe` (Express +
PostgreSQL, `backend/app.js` + `backend/routes/`). Tidak ada lagi bagian
"rancangan"; rancangan JWT/refresh-token lama sudah dibuang — autentikasi
memakai sesi cookie server-side.

Disinkronkan 23 Desember 2026 (issue #32) dengan keadaan kode setelah
#44–#48. Bukti perilaku: `backend/api.test.http` (49 request,
`npm run test:api`) dan tes backend (`npm test`).

## Konvensi

- Base path `/api`; port `PORT` (default 3000). JSON UTF-8.
- CORS hanya origin di `FRONTEND_ORIGIN` (pisah koma); origin lain
  ditolak **403 `CORS_ORIGIN_NOT_ALLOWED`**. Request non-GET dari origin
  tak terdaftar juga 403 (pertahanan CSRF) dan cookie sesi `httpOnly`.
- Waktu ISO 8601 dengan offset; tanpa offset dianggap WIB (`+07:00`).
  Respons waktu booking memakai format `...+07:00`.
- Uang bilangan bulat Rupiah (IDR), disimpan `bigint`.
- ID kendaraan/kota berupa slug; ID booking UUID; ID pengguna integer.
- Setiap respons membawa header `X-Request-Id`; respons `/api` memakai
  `Cache-Control: no-store` dan security headers (lihat
  `docs/OPERASIONAL.md`).
- Role hanya **`admin`** dan **`client`** (tidak ada perental/customer).
  Akun bawaan `admin`/`admin` dari migrasi 1799 tetap dipakai apa adanya
  sesuai keputusan pemilik; ganti password bersifat sukarela.

## Bentuk respons

Sukses endpoint data:

```json
{ "data": { } }
{ "data": [ ], "meta": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 } }
```

Sukses endpoint auth (kompatibilitas frontend):

```json
{ "message": "Login berhasil.", "user": { "id": 1, "nama": "...", "email": "...", "role": "client", "accountStatus": "active", "emailVerified": true } }
```

Error (semua endpoint):

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [{ "field": "pickupAt", "message": "..." }], "requestId": "..." } }
```

Endpoint auth juga menyertakan `message` di level atas. Konvensi status:

| Status | Arti |
|---|---|
| 400 | Filter/query tidak valid (`INVALID_FILTER`), JSON rusak, format auth lama |
| 401 | Belum login / kredensial salah |
| 403 | Tidak berizin, akun suspended, email belum terverifikasi, origin ditolak |
| 404 | Resource/endpoint tidak ditemukan |
| 409 | Konflik state (transisi status/pembayaran, idempotency, admin terakhir, email terdaftar) |
| 413 / 415 | Upload terlalu besar / tipe gambar tidak didukung |
| 422 | Validasi field body (`details` per field) |
| 429 | Rate limit (header `Retry-After`, `RateLimit-*`) |
| 502 / 503 | Storage foto tidak terjangkau / belum terkonfigurasi, DB belum siap (`/readyz`) |

Validasi tidak diam-diam: filter salah = 400 (bukan mengembalikan semua
data), kunci izin tak dikenal = 422, URL foto wajib HTTPS (http hanya
localhost), `pickupAt` maksimal 365 hari ke depan, durasi sewa maks 90 hari.

## Health

| Endpoint | Keterangan |
|---|---|
| `GET /healthz` | Liveness: `{data:{status:"ok",uptimeSeconds}}` |
| `GET /readyz` | Readiness: 200 bila DB menjawab < 2 dtk, selain itu 503. Health check Render |
| `GET /` | Teks kompatibilitas lama, mengikuti readiness |

## Autentikasi (`backend/routes/auth.js`)

Sesi cookie `rentgo.sid` (store PostgreSQL `user_sessions`, ID sesi
dirotasi saat login/ganti password, maks 8 jam rolling). Akun suspended
dan email belum terverifikasi ditolak di setiap request terautentikasi.

| Endpoint | Keterangan |
|---|---|
| `POST /api/register` `{nama,email,password}` | 201. Akun `client` belum terverifikasi; email verifikasi dikirim (token hash, sekali pakai, 24 jam). Email terdaftar = 409 `EMAIL_TAKEN` |
| `POST /api/verify-email` `{token}` | Verifikasi email. Token salah/kedaluwarsa = 400 `INVALID_TOKEN` |
| `POST /api/resend-verification` `{email}` | Respons generik (tidak membocorkan email terdaftar) |
| `POST /api/forgot-password` `{email}` | Respons generik; tautan reset 1 jam |
| `POST /api/reset-password` `{token,newPassword}` | Reset + tandai email terverifikasi; sesi lain dimatikan |
| `POST /api/login` `{email,password}` | 200 `{message,user}`. Salah = 401; suspended/belum verifikasi = 403 |
| `POST /api/change-password` `{currentPassword,newPassword}` | Wajib login; sesi lain dimatikan, sesi ini dirotasi |
| `POST /api/logout` | 204, cookie dibersihkan |
| `GET /api/me` | `{user}` sesi saat ini; 401 bila belum login |

Password minimal 8 karakter, maks 72 byte (batas bcrypt). Pengiriman
email perlu env SMTP; tanpa SMTP di development tautan masuk log server,
di production tidak dikirim (peringatan log, token tidak dicetak).
`ALLOW_DEV_AUTH_TOKENS=true` (khusus non-production) mengembalikan token
di respons untuk `api.test.http`.

## Lokasi hub (`backend/routes/locations.js`)

| Endpoint | Keterangan |
|---|---|
| `GET /api/locations` | Daftar hub aktif: `{id,code,name,status,city,icon,color,latitude,longitude}` |
| `GET /api/locations/map` | Peta terpadu semua hub + `vehicleCount`, tile Leaflet/OpenStreetMap (gratis, tanpa API key), `center`, `bounds` |
| `GET /api/locations/:locationId/map` | Koordinat satu hub + URL tile/OSM; 404 bila kota tidak ada, 503 bila koordinat belum dikonfigurasi |

## Armada (`backend/routes/vehicles.js`)

| Endpoint | Keterangan |
|---|---|
| `GET /api/vehicles` | Query: `type=car\|motor\|luxury` (`car` = car+luxury), `rentalType=self\|driver`, `cityId`, `category`, `q`, `pickupAt`+`returnAt` (filter stok tersedia), `page`, `limit` (1–100). Respons `{data,meta}` |
| `GET /api/vehicles/:vehicleId` | Detail kendaraan aktif; 404 bila tidak ada |
| `GET /api/vehicles/:vehicleId/availability?cityId&pickupAt&returnAt[&rentalType]` | `{available,vehicleId,cityId,pickupAt,returnAt}` |

Objek kendaraan: `{id(slug),name,category,type,year,badge,badgeColor,
description,image,fallbackImage,seats,transmission,fuel,price,priceUnit,
rating,trips,supportsSelf,supportsDriver}`.

## Pemesanan (`backend/routes/bookings.js`)

Harga selalu dihitung server: `vehicleSubtotal = price × hari` (durasi
dibulatkan ke atas per 24 jam, min 1), supir Rp200.000/hari kecuali motor
atau fuel `Termasuk Supir`, diskon 0. Quote berlaku 10 menit.

| Endpoint | Keterangan |
|---|---|
| `POST /api/bookings/quote` `{vehicleId,cityId,rentalType,pickupAt,returnAt}` | `{available,durationDays,priceBreakdown,expiresAt}`; stok habis = 409 |
| `POST /api/bookings` (+ `customer{name,phone}`, header opsional `Idempotency-Key` 16–100 char) | 201 booking + `accessToken` **sekali** (DB hanya menyimpan hash). Replay key sama+payload sama mengembalikan booking awal tanpa token; payload beda = 409. Tamu boleh booking; akun login terikat akun (suspended/belum verifikasi ditolak) |
| `GET /api/bookings/mine` | Histori booking akun login (`client`/`admin`) |
| `GET /api/bookings/:bookingId` | Detail via sesi pemilik **atau** header `X-Booking-Token` (bukan query string). Selain itu 404 |
| `POST /api/bookings/:bookingId/cancel` | Batalkan `pending_confirmation`/`confirmed` (pemilik/token) |

Status booking: `pending_confirmation → confirmed → ongoing → completed`,
atau `cancelled`/`rejected`/`expired`. Booking pending belum dibayar
menahan stok maksimal `BOOKING_PENDING_TTL_MINUTES` (default 120 menit)
lalu `expired` dan stok terlepas; batas pending aktif per akun/IP
(default 3/5). Rincian: `docs/PEMBAYARAN-DAN-EXPIRY.md`.

Objek booking: `{id,status,vehicle{id,name},customer{name,phone},cityId,
rentalType,pickupAt,returnAt,durationDays,paymentStatus,paymentVerified,
pendingExpiresAt,priceBreakdown{vehicleSubtotal,driverSubtotal,discount,
total,currency},createdAt,cancelReason?,accessToken?}`.

## Admin (`backend/routes/admin.js`, prefix `/api/admin`)

Akses per endpoint memakai izin (`dashboard.view`, `users.view/manage`,
`roles.manage`, `vehicles.view/manage`, `transactions.view/manage`,
`reports.export`); role `admin` selalu semua izin. Mengubah role/status
pengguna dan matriks izin juga wajib role admin sungguhan. Semua tindakan
admin tercatat di `admin_audit_log` (pembayaran juga di `payments`).

| Endpoint | Keterangan |
|---|---|
| `GET /dashboard` | Total pengguna/kendaraan/booking, `revenue`, `paidRevenue` (hanya pembayaran terverifikasi, booking tidak batal), statistik bulanan, per status/pembayaran, aktivitas terakhir |
| `GET /me/permissions` | `{role,permissions}` izin efektif pengguna login |
| `GET /users?role&status&q&page&limit` | Daftar pengguna + jumlah booking + total terbayar terverifikasi. Filter salah = 400 |
| `GET /users/:id` | Detail pengguna + 10 transaksi terakhir |
| `PATCH /users/:id/role` `{role}` | Ubah role; admin aktif terakhir tidak bisa di-demote (409 `LAST_ADMIN`) |
| `PATCH /users/:id/status` `{status:active\|suspended}` | Suspend/aktifkan; tidak bisa suspend diri/admin terakhir |
| `GET /roles` | Katalog izin + matriks per role |
| `PUT /roles` `{roles:{client:[...]}}` | Simpan matriks; kunci tak dikenal = 422; admin tidak bisa diubah |
| `GET /bookings?status&paymentStatus&q&from&to&page&limit` | Daftar transaksi; filter salah = 400 `INVALID_FILTER` |
| `GET /bookings/:id` | Detail transaksi + riwayat audit `payments` |
| `PATCH /bookings/:id/payment` `{paymentStatus,paymentMethod,amount?,reference?,paidAt?,note?}` | Pembayaran manual teraudit + state machine (#47): metode wajib untuk paid/refunded, referensi wajib kecuali tunai, amount harus sama total, paid pada booking batal ditolak 409, refund/reversal beraturan |
| `PATCH /bookings/:id/status` `{status,reason?}` | Transisi status booking; `ongoing`/`completed` wajib lunas |
| `GET /reports/transactions?status&paymentStatus&q&from&to&page&limit` | Laporan berpaginasi eksplisit (`meta.truncated`), summary seluruh hasil filter, legacy belum terverifikasi terpisah |
| `GET /vehicles?includeInactive=true\|false` | Kendaraan + stok per hub |
| `POST /vehicles` | Buat kendaraan (slug `id` unik, harga Rp1.000–100.000.000, URL foto HTTPS, `stocks[]`) |
| `PATCH /vehicles/:slug` | Ubah kendaraan/stok; foto lama di bucket dibersihkan bila diganti |
| `DELETE /vehicles/:slug` | Soft delete (`active=false`), 204 |
| `POST /uploads/vehicle-photo` | Body byte gambar JPG/PNG/WebP maks 2 MB (magic bytes dicek, EXIF dibuang) → 201 `{url}` Supabase Storage; 503 bila storage belum terkonfigurasi |

## Rate limit

Login 10/15 mnt/IP, register 5/jam/IP, email 5/jam/IP+email, token
20/15 mnt/IP, quote 120/10 mnt/IP, katalog 600/10 mnt/IP, booking
30/10 mnt/IP, cek pesanan 60/10 mnt/IP, admin 600/10 mnt/akun, upload
30/jam/akun. Counter in-memory satu instance — batasannya di
`docs/OPERASIONAL.md`.

## Database

Skema dan relasi: `backend/DATABASE.md`. Migrasi `node-pg-migrate` di
`backend/migrations/` (terakhir 1803 `admin_audit_log`); jalankan
`npm run migrate-up` (membaca `DATABASE_URL` env / `backend/.env` lokal),
lalu `npm run seed` (production tidak menimpa data yang sudah ada).

## Pengujian

- `cd backend && npm test` — unit + integrasi (integrasi butuh
  `TEST_DATABASE_URL` ke DB termigrasi+seed; tanpa itu dilewati).
- `cd backend && npm run test:api` — `api.test.http` 49 request melawan
  backend lokal termigrasi+seed yang dijalankan dengan
  `ALLOW_DEV_AUTH_TOKENS=true` (httpyac terpaku versi 6.16.7).
- `cd backend && npm run test:coverage` — coverage tes backend.
- `cd frontend && npm test` — tes frontend; `npm run lint`, `npm run build`.

## Deploy & env

Frontend Vercel (`frontend/vercel.json` rewrite SPA), backend Render
(`render.yaml`, health check `/readyz`), database/storage Supabase,
Sentry opsional via DSN env (no-op bila kosong). Panduan persis:
`docs/DEPLOY.md`. Daftar env lengkap: `backend/.env.example` dan
`frontend/.env.example`.
