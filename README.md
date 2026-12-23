Rent-Go (Aplikasi Untuk Rental Kendaraan Umum)

Nama Anggota 🫡:

Alfian Wahyu Di Saputra
Juan Stefan Giovani
Arya Fendy Anggriawan
Descriptions: SRK adalah aplikasi berbasis web yang digunakan untuk memudahkan pengguna dalam mencari dan melakukan penyewaan kendaraan secara online. Pengguna dapat melihat daftar kendaraan, mencari dan memfilter kendaraan, melakukan pemesanan, serta melihat riwayat dan status rental. Sementara itu, administrator dapat mengelola data kendaraan, pelanggan, pemesanan rental, serta memantau statistik dan aktivitas melalui dashboard.

Aplikasi ini dilengkapi dengan sistem autentikasi berbasis role, CRUD data kendaraan, pencarian dan filtering, validasi data, dashboard analitik, serta penyimpanan foto kendaraan menggunakan cloud storage.

## Struktur & menjalankan lokal

- `frontend/` — React + Vite (halaman client + halaman `/admin`).
- `backend/` — Express + PostgreSQL (`backend/API_CONTRACT.md` kontrak API,
  `backend/DATABASE.md` skema).
- `docs/` — `DEPLOY.md` (Vercel + Render + Supabase + Sentry),
  `OPERASIONAL.md` (logging, audit, rate limit, health), 
  `PEMBAYARAN-DAN-EXPIRY.md`, `CATATAN-AUDIT.md`, `MILESTONES.md`,
  `ci-usulan/` (usulan workflow, menunggu push manual pemilik repo).
- `render.yaml` — Blueprint backend Render; `frontend/vercel.json` —
  rewrite SPA Vercel (refresh `/admin` tidak 404).

Lokal: salin `backend/.env.example` → `backend/.env` dan
`frontend/.env.example` → `frontend/.env`, lalu:

```bash
cd backend && npm install && npm run migrate-up && npm run seed && npm start
cd frontend && npm install && npm run dev
```

## CI/CD & deploy

- Workflow **CI** saat ini (`.github/workflows/ci.yml`) menjalankan lint,
  build, dan tes backend pada push/PR ke `main`. Usulan perluasan (CI di
  semua branch fitur, tes frontend, coverage threshold, `npm audit`) ada
  di `docs/ci-usulan/` dan **menunggu push manual pemilik repo** karena
  Muse GitHub App tidak punya izin Workflows — perintah persis di
  `docs/ci-usulan/README.md`. Dependabot mingguan sudah aktif
  (`.github/dependabot.yml`).
- Workflow **CD** saat ini masih men-deploy frontend ke GitHub Pages.
  Deploy production yang disiapkan: frontend **Vercel** (Root Directory
  `frontend`, env `VITE_API_URL` = URL backend HTTPS) + backend
  **Render** (Blueprint `render.yaml`, health check `/readyz`, migrasi
  otomatis sebelum start) + database/storage **Supabase** + **Sentry**
  opsional via DSN env (no-op bila kosong). Langkah persis, daftar env,
  dan smoke test: `docs/DEPLOY.md`. Sisi kode siap; akun deploy dan env
  rahasia diisi pemilik di dashboard masing-masing.
- Semua variabel `VITE_*` terlihat di browser dan tidak boleh berisi
  secret. Env backend production antara lain `NODE_ENV=production`,
  `DATABASE_URL` (`sslmode=verify-full` + `DB_CA_CERT`), `SESSION_SECRET`
  acak ≥ 32 karakter (placeholder ditolak), `FRONTEND_ORIGIN` +
  `APP_BASE_URL` = domain frontend, `SESSION_SAME_SITE=none` +
  `SESSION_COOKIE_SECURE=true` (beda domain), SMTP untuk email
  verifikasi/reset, dan `SUPABASE_*` untuk unggah foto.

## Kredit Foto Armada

Foto kendaraan armada berasal dari Wikimedia Commons. Gambar berlisensi CC BY-SA 4.0/CC BY 4.0 digunakan sesuai ketentuan lisensinya; gambar CC0 didedikasikan ke domain publik.

| Kendaraan | Foto | Kontributor | Lisensi |
|---|---|---|---|
| Toyota Avanza | [2022 Toyota Avanza (PH)](https://commons.wikimedia.org/wiki/File:2022_Toyota_Avanza_%28PH%29.jpg) | Ethan Llamas | CC BY-SA 4.0 |
| Honda Brio Satya | [2023 Honda Brio Satya](https://commons.wikimedia.org/wiki/File:2023_Honda_Brio_Satya_1.2_E_in_Rallye_Red_%28Front%29.png) | MoCars | CC0 |
| Mitsubishi Xpander | [2021 Mitsubishi Xpander Ultimate Indonesia](https://commons.wikimedia.org/wiki/File:2021_Mitsubishi_Xpander_Ultimate_%28Indonesia%29_front_view.jpg) | Andra Febrian | CC BY-SA 4.0 |
| Toyota Innova Zenix | [Toyota Innova Zenix 2.0 V 2023](https://commons.wikimedia.org/wiki/File:Toyota_%28Innova%29_Zenix_2.0_V_2023_%281%29.jpg) | Ethan Llamas | CC BY-SA 4.0 |
| Toyota Rush | [2024 Toyota Rush GR Sport Indonesia](https://commons.wikimedia.org/wiki/File:2024_Toyota_Rush_GR_Sport_%28Indonesia%29_front_view.jpg) | Andra Febrian | CC0 |
| Honda BeAT | [2019 Honda BeAT eSP CBS 110](https://commons.wikimedia.org/wiki/File:2019_Honda_BeAT_eSP_CBS_110_%2820200623%29.jpg) | オーバードライブ83 | CC BY-SA 4.0 |
| Honda Vario 160 | [2022 Honda Vario 160 ABS](https://commons.wikimedia.org/wiki/File:2022_Honda_Vario_160_ABS_%2820221105%29.jpg) | オーバードライブ83 | CC BY-SA 4.0 |
| Honda PCX 160 | [Honda PCX 160 (Indonesia, 2025)](https://commons.wikimedia.org/wiki/File:Honda_PCX_160_%285th_model%29_%28Indonesian_%26_East_Timorese_specific-market%29_in_Indonesia_%28February_2025%29_00.jpg) | Firzafp | CC BY 4.0 |
| Yamaha NMAX 155 | [2025 Yamaha NMAX 155 Standard](https://commons.wikimedia.org/wiki/File:2025_Yamaha_NMAX_155_Standard.jpg) | Chanokchon | CC BY-SA 4.0 |
| Yamaha Aerox 155 | [2021 Yamaha Aerox 155 ABS](https://commons.wikimedia.org/wiki/File:2021_Yamaha_Aerox_155_ABS.jpg) | Chanokchon | CC BY-SA 4.0 |
| Wuling Air ev | [2022 Wuling Air EV, Central Surabaya](https://commons.wikimedia.org/wiki/File:2022_Wuling_Air_EV%2C_Central_Surabaya.jpg) | Alex Neman | CC BY-SA 4.0 |
| BYD Atto 3 | [BYD Atto 3](https://commons.wikimedia.org/wiki/File:BYD_Atto_3_1X7A6494.jpg) | Alexander Migl | CC BY-SA 4.0 |
| Hyundai IONIQ 5 | [Hyundai Ioniq 5](https://commons.wikimedia.org/wiki/File:Hyundai_Ioniq_5.jpg) | TTTNIS | CC0 |

## Menjalankan dengan Supabase (database hosting)

1. Buat project di Supabase, lalu ambil connection string: **Project Settings → Database → Connection string**.
   Gunakan **Session pooler** (port 5432) dan tambahkan `?sslmode=verify-full` di akhir URL. Unduh sertifikat CA di **Project Settings → Database → SSL Configuration**, simpan sebagai file PEM di mesin/server (jangan commit), lalu isi `DB_CA_CERT_PATH` (atau `DB_CA_CERT`) di `backend/.env`. Tanpa CA yang cocok koneksi SSL ditolak; `sslmode=no-verify` hanya fallback eksplisit lewat `DB_SSL_ALLOW_NO_VERIFY=true` dan tidak disarankan untuk production.
2. Salin `backend/.env.example` menjadi `backend/.env`, isi `DATABASE_URL`, `SESSION_SECRET`, dan `FRONTEND_ORIGIN`.
3. Di folder `backend`: `npm install`, `npm run migrate-up`, lalu `npm run seed` (seed production tidak menimpa data yang sudah ada).
   Migrasi terakhir mengaktifkan Row Level Security agar tabel tidak terbuka lewat API publik Supabase.
4. Jalankan backend: `npm start` (folder `backend`), frontend: `npm run dev` (folder `frontend`).
5. Akun admin bawaan adalah `admin`/`admin` dari migrasi 1799 dan, sesuai keputusan pemilik, tetap dipakai apa adanya di lokal maupun production: tidak ada pemaksaan ganti password, banner wajib, atau pemblokiran API. Ganti password tersedia sebagai opsi sukarela lewat menu **Ganti Password** setelah login. Bila operator ingin akun admin tambahan, provision secara opsional tanpa menaruh password di kode: atur `ADMIN_EMAIL` (email lain, bukan `admin`) dan `ADMIN_PASSWORD` di environment sementara/secret manager operator, lalu jalankan `npm run provision-admin` dari folder `backend`; bersihkan variabel setelah selesai. Password akun tambahan harus unik, kuat, minimal 12 karakter, dan tidak dimasukkan ke command yang tercatat. Provisioning tidak menonaktifkan atau mengubah akun bawaan `admin/admin`.

### Deployment (Vercel + Render)

Ikuti `docs/DEPLOY.md`: frontend Vercel (Root Directory `frontend`,
`VITE_API_URL` HTTPS, rewrite SPA di `frontend/vercel.json`), backend
Render lewat `render.yaml` (migrasi otomatis, health check `/readyz`),
database/storage Supabase, Sentry opsional. Karena frontend dan API beda
domain, cookie sesi production memakai `SESSION_SAME_SITE=none` +
`SESSION_COOKIE_SECURE=true` dan `FRONTEND_ORIGIN` harus persis domain
frontend (origin lain ditolak 403). Akun admin bawaan `admin/admin`
tetap aktif apa adanya setelah migrasi (keputusan pemilik; tidak diklaim
sudah diamankan).

## Cakupan fitur

| Fitur | Status |
|---|---|
| Autentikasi berbasis role (client, admin), sesi di database, rate limiting login/registrasi | ✅ |
| Verifikasi email pendaftar baru, kirim ulang verifikasi, lupa/reset password via tautan email, ganti password saat login (client & admin) | ✅ (pengiriman email perlu env SMTP; tanpa SMTP tautan hanya masuk log server di development) |
| Daftar armada, pencarian, filter kota/jenis/kategori/tanggal (stok dicek server) | ✅ |
| Pemesanan nyata ke server (harga, ketersediaan, idempotency), riwayat akun, pembatalan | ✅ |
| Cek status & pembatalan pesanan tanpa akun (nomor pesanan + kode akses, menu **Cek Pesanan**) | ✅ |
| Halaman admin `/admin`: dashboard statistik, pengguna, role & izin per endpoint, CRUD kendaraan + stok, transaksi, laporan ekspor Excel/PDF | ✅ |
| Peta terpadu semua hub (Leaflet + OpenStreetMap gratis) | ✅ |
| Booking pending kedaluwarsa otomatis (default 2 jam) + pembayaran manual teraudit/state machine | ✅ (payment gateway belum terintegrasi; lihat `docs/PEMBAYARAN-DAN-EXPIRY.md`) |
| Observability: log JSON terstruktur + request-id, audit log admin, health `/healthz`+`/readyz`, graceful shutdown, Sentry via DSN env (no-op bila kosong) | ✅ (lihat `docs/OPERASIONAL.md`) |
| Foto kendaraan di cloud storage (Supabase Storage) atau URL gambar | ✅ (perlu konfigurasi di bawah) |
| Validasi data di server (422 dengan rincian per field) | ✅ |

### Penyimpanan foto (Supabase Storage)

1. Supabase → **Storage** → buat bucket `vehicle-photos`, centang **Public bucket**.
2. Isi `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` di `backend/.env` (lihat `.env.example`).
   Kunci `service_role` hanya untuk backend — jangan dimasukkan ke frontend atau repository.
3. Di panel Admin → Kendaraan → Tambah/Ubah, pilih file JPG/PNG/WebP (maks 2 MB). Tanpa konfigurasi ini unggah ditolak dengan pesan jelas; URL gambar tetap bisa diisi manual.

## Pengujian

- `cd backend && npm test` menjalankan tes unit (termasuk konfigurasi production/SSL/token); tes integrasi (login, verifikasi email, reset/ganti password, role, booking, idempotency, stok habis, admin, provisioning) otomatis dilewati bila `TEST_DATABASE_URL` kosong.
- `cd backend && npm run test:api` menjalankan `api.test.http` (49 request) melawan backend lokal yang sudah termigrasi+seed dan dijalankan dengan `ALLOW_DEV_AUTH_TOKENS=true` agar alur verifikasi/reset bisa diuji tanpa SMTP (opsi ini tidak berpengaruh di production).
- Menjalankan tes integrasi lokal: buat database kosong, jalankan migrasi + seed ke database itu, lalu
  `TEST_DATABASE_URL=postgres://user:pass@localhost:5432/rentgo_test npm test`.
  Jangan arahkan ke database produksi: tes membuat akun/pesanan uji (pesanan dibatalkan setelah tes).
- `cd frontend && npm test` menjalankan tes frontend; `npm run lint` dan `npm run build` untuk lint/build. `cd backend && npm run test:coverage` untuk coverage backend.
- Workflow CI menjalankan lint, build, dan tes backend (integrasi dengan PostgreSQL service) pada push/PR ke `main`; perluasan ke branch fitur + tes frontend + coverage + audit menunggu push manual usulan di `docs/ci-usulan/`.

## Catatan keamanan operasional

- Pembatas login/registrasi dan beberapa endpoint memakai memori proses. Ini sesuai hanya untuk satu instance. Sebelum menjalankan backend pada beberapa instance atau fungsi serverless, pindahkan counter ke Redis/Upstash atau tabel PostgreSQL dengan operasi atomik dan masa kedaluwarsa agar pembatas tetap konsisten lintas instance.
- Akun bawaan `admin/admin` tetap dipakai apa adanya sesuai keputusan pemilik, di lokal maupun production, tanpa pemaksaan ganti password. Ini berarti kredensial bawaan tersebut **tidak** diamankan oleh aplikasi; ganti password hanya tersedia sebagai opsi sukarela lewat menu **Ganti Password**. Operator dapat pula membuat akun admin tambahan secara opsional dengan `npm run provision-admin` (`ADMIN_EMAIL` email lain + `ADMIN_PASSWORD` dari secret manager/environment sementara; bersihkan environment setelahnya) — provisioning tidak menonaktifkan atau mengubah akun bawaan.
- Konfigurasi production tidak mati diam-diam: secret placeholder/fallback ditolak, `SESSION_COOKIE_SECURE=false` ditolak, dan bila `NODE_ENV` kosong tetapi ada sinyal production (origin https non-localhost/database remote/cookie secure) backend memperlakukannya sebagai production. SSL database remote diverifikasi penuh secara bawaan; `no-verify` hanya lewat opt-in eksplisit `DB_SSL_ALLOW_NO_VERIFY=true`.
- Kode akses booking hanya disimpan sebagai hash SHA-256 dan hanya diterima lewat header `X-Booking-Token` (bukan query string); replay Idempotency-Key (minimal 16 karakter, terikat akun/IP) tidak mengembalikan kode akses. Token verifikasi/reset juga disimpan sebagai hash, sekali pakai, dan kedaluwarsa (24 jam/1 jam).
