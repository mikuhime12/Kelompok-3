# Deploy Rent-Go: Vercel (frontend) + Railway (backend) + Supabase (database)

Status: **production sudah online** (issue #33) — frontend Vercel di
`https://kelompok-3-ochre.vercel.app`, backend Railway di
`https://kelompok-3-production.up.railway.app` (`/readyz` 200,
`database: ok`), database/storage Supabase. Yang belum terbukti adalah
run CD hijau dari merge ke `main` (cycle test Tugas 6, langkah 7):
secret/variable Actions di bawah harus lengkap dulu, kalau tidak job CD
gagal eksplisit. Env rahasia tetap hanya di dashboard masing-masing.

Branch yang di-deploy: `main` (struktur `frontend/` + `backend/`).
Setiap push/merge ke `main` menjalankan pipeline CD
`.github/workflows/cd.yml`: build produksi frontend, deploy backend
ke Railway via Railway CLI (`railway up`), deploy frontend ke Vercel via Deploy
Hook, lalu smoke test URL publik. Urutan awal penting karena
frontend dan backend saling butuh URL satu sama lain.

Keputusan pemilik yang berlaku: akun bawaan `admin`/`admin` tetap dipakai
apa adanya di lokal maupun production (tanpa pemaksaan ganti password).
Kredensial itu tidak diklaim sudah diamankan; ganti password tersedia
sebagai opsi sukarela di menu **Ganti Password**.

## 1. Database + Storage (Supabase)

1. Buat project Supabase. Ambil connection string **Session pooler**
   (port 5432): Project Settings → Database → Connection string. Tambahkan
   `?sslmode=verify-full` di akhir — ini nilai `DATABASE_URL`.
2. Unduh sertifikat CA: Project Settings → Database → SSL Configuration.
   Isi PEM-nya ke env Railway `DB_CA_CERT` (jangan commit file CA).
   Tanpa CA yang cocok koneksi SSL ditolak — itu disengaja.
   `DB_SSL_ALLOW_NO_VERIFY=true` hanya fallback eksplisit, tidak disarankan.
3. Storage → buat bucket `vehicle-photos`, centang **Public bucket**
   (foto kendaraan memang publik).
4. Project Settings → API: catat `SUPABASE_URL` dan kunci
   **service_role** (rahasia, hanya env backend Railway).

Migrasi tidak perlu dijalankan manual dari lokal: `backend/railway.json`
menjalankan `npm run migrate-up` sebelum server start, dan
`node-pg-migrate` sudah di `dependencies`. Seed data awal sekali saja
setelah deploy pertama (dari lokal dengan `DATABASE_URL` production di
`backend/.env`, atau Railway Shell bila tersedia):

```bash
cd backend && npm run seed
```

Seed mode production tidak menimpa data yang sudah ada (edit admin aman);
hanya baris yang belum ada yang ditambahkan.

## 2. Backend (Railway)

1. Railway Dashboard → New Project → **Deploy from GitHub repo** →
   pilih repo Kelompok-3. Di service yang terbentuk: Settings →
   **Root Directory: `backend`**. File `backend/railway.json`
   mengatur build (`npm prune --omit=dev`), start
   (`npm run migrate-up && npm start`), dan healthcheck `/readyz`.
   Matikan GitHub auto-deploy service agar deploy satu jalur lewat
   pipeline CD.
2. Settings → Networking → **Generate Domain** untuk URL publik,
   mis. `https://rent-go-backend.up.railway.app`.
3. Tab Variables, isi env production:
   - `DATABASE_URL` (langkah 1.1) dan `DB_CA_CERT` (langkah 1.2),
     atau sementara `DB_SSL_ALLOW_NO_VERIFY=true`.
   - `NODE_ENV=production`, `SESSION_SAME_SITE=none`,
     `SESSION_COOKIE_SECURE=true`, `TRUST_PROXY=1`,
     `SUPABASE_BUCKET=vehicle-photos`, `DB_POOL_MAX=5`.
     JANGAN isi `PORT` manual: Railway menyuntikkannya.
   - `SESSION_SECRET`: acak ≥ 32 karakter. Placeholder ditolak.
   - `FRONTEND_ORIGIN` + `APP_BASE_URL`: sementara domain Vercel
     rencana, diperbaiki persis di langkah 4.
   - Email: `BREVO_API_KEY` + `MAIL_FROM` — wajib agar verifikasi
     email/reset password terkirim di production. Railway
     Free/Trial/Hobby memblokir outbound SMTP (Gmail SMTP selalu
     timeout), jadi jalur utama adalah Brevo HTTPS API; langkah
     aktivasinya di bagian "Email (Brevo)" di bawah. SMTP
     (`SMTP_HOST` dst.) hanya fallback lokal/VPS.
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (langkah 1.4).
   - `SENTRY_DSN` (opsional); kosong = Sentry no-op.
4. Deploy, lalu verifikasi `<url>/readyz` → status ready dan
   `<url>/healthz` → liveness. Catatan biaya: Railway tidak punya
   free-tier permanen; akun baru dapat trial credit dan setelahnya
   plan berbayar termurah — pantau usage agar tetap nol/biaya minimal
   untuk tugas.

## 3. Frontend (Vercel)

1. Vercel → Add New Project → import repo Kelompok-3.
2. **Root Directory: `frontend`**, framework Vite (terdeteksi otomatis),
   production branch = branch deploy. `VITE_BASE_PATH` dikosongkan
   (itu hanya untuk GitHub Pages).
3. Environment Variables:
   - `VITE_API_BASE_URL` = URL backend Railway (HTTPS, tanpa `/` di
     akhir; nama lama `VITE_API_URL` masih diterima sebagai alias).
     Kosong/bukan HTTPS/localhost membuat aplikasi production menolak
     request dengan pesan konfigurasi eksplisit.
   - `VITE_SENTRY_DSN` (opsional, langkah 6).
   - `VITE_WHATSAPP_NUMBER` (opsional; kosong = tombol bantuan disembunyikan).
   Semua `VITE_*` terlihat publik di browser — jangan isi rahasia.
4. `frontend/vercel.json` sudah berisi rewrite SPA modern + security
   headers, jadi refresh langsung di `/admin` tidak 404 dan aset statis
   tidak tertelan fallback.

## 4. Sambungkan keduanya

1. Di Railway, set `FRONTEND_ORIGIN` dan `APP_BASE_URL` = domain Vercel
   persis (mis. `https://rent-go.vercel.app`, tanpa path), lalu redeploy
   backend. Origin lain ditolak CORS dengan 403.
2. Bila env Vercel diubah, redeploy frontend (env Vite dibaca saat build).

## 5. Smoke test production (wajib sebelum link disebar)

- [ ] Halaman client tampil; katalog + peta hub (Leaflet/OpenStreetMap) tampil.
- [ ] Register akun baru → email verifikasi sampai → klik tautan → login bisa.
- [ ] Login `admin`/`admin` langsung masuk dashboard `/admin`.
- [ ] Refresh langsung di `/admin` tidak 404.
- [ ] Buat booking → muncul di admin → tandai pembayaran → konfirmasi.
- [ ] Unggah foto mobil dari admin (menguji bucket Supabase + EXIF dibuang).
- [ ] Ekspor laporan Excel/PDF dari admin.
- [ ] `<url-backend>/readyz` 200; log Railway menampilkan baris JSON
      terstruktur dengan `requestId`.

## 6. Sentry (opsional, sisi kode sudah siap)

1. Buat dua project Sentry (platform Node.js dan React/JavaScript),
   ambil DSN masing-masing. DSN tidak ditulis di repo.
2. Backend: isi `SENTRY_DSN` di Railway. Frontend: isi
   `VITE_SENTRY_DSN` di Vercel lalu redeploy.
3. Kosong/tidak valid = no-op total. Error 500 backend, error render
   frontend (Error Boundary), dan error global browser terkirim sebagai
   event envelope; secret disaring dari konteks (`backend/lib/logger.js`).

## 7. Workflow GitHub (CD Tugas 6)

- `.github/workflows/ci.yml`: lint, test, dan build pada push/PR.
- `.github/workflows/cd.yml`: berjalan otomatis pada **push ke
  `main`** (dan bisa dipicu manual lewat workflow_dispatch):
  1. build produksi frontend dengan `VITE_API_BASE_URL` cloud,
  2. `railway up` dengan `RAILWAY_TOKEN` (deploy backend),
  3. POST `VERCEL_DEPLOY_HOOK_URL` (deploy frontend),
  4. smoke test `BACKEND_PUBLIC_URL/readyz` + `FRONTEND_PUBLIC_URL`
     (retry +/- 3 menit untuk cold start Railway free-tier).
- Konfigurasi sekali di GitHub repo > Settings > Secrets and
  variables > Actions:
  - Secrets: `RAILWAY_TOKEN` (Railway > Project > Settings > Tokens,
    project token environment production), `VERCEL_DEPLOY_HOOK_URL`
    (Vercel > project > Settings > Git > Deploy Hooks, branch `main`).
    Keduanya dibaca `cd.yml` dari `secrets.*`, jadi jangan ditaruh di
    Variables.
  - Variables: `RAILWAY_SERVICE_ID` (Railway > service backend >
    Settings > Service ID; dibaca dari `vars.*`, bukan Secret),
    `VITE_API_BASE_URL` (URL HTTPS backend Railway),
    `BACKEND_PUBLIC_URL` (URL publik backend untuk smoke test),
    `FRONTEND_PUBLIC_URL` (URL publik frontend Vercel).
  Secret/variable yang belum diisi membuat job CD gagal dengan pesan
  eksplisit — itu disengaja, bukan hijau palsu.
- Matikan GitHub auto-deploy di Railway service agar deploy
  backend satu jalur lewat CD; `backend/railway.json` mengatur
  build/start/healthcheck. Di Vercel, bila Git
  auto-deploy production juga aktif, deploy bisa terjadi dua kali
  dengan isi sama; nonaktifkan bila plan tim memungkinkan.
- Dependabot (`.github/dependabot.yml`) aktif untuk PR pembaruan
  dependensi mingguan.
- Siklus bukti Tugas 6 (cycle test): PR kecil ke `main` → 1 approval →
  merge → run CD hijau 4 job (verify-frontend, deploy-backend,
  deploy-frontend, smoke-test) → versi online terbit dari commit merge
  yang sama. Urutan ini hanya hijau bila secret/variable di atas sudah
  lengkap **sebelum** merge; merge lebih dulu membuat run CD merah
  dengan pesan nama yang kurang. Bukti yang disimpan: screenshot
  halaman run CD hijau + log smoke-test, deployment Railway ACTIVE dan
  Vercel Ready dari commit yang sama, dan tab `/readyz` backend.
  Run CI hijau bukan pengganti bukti CD ini.

## Email (Brevo HTTPS API, issue #28)

Railway Free/Trial/Hobby memblokir outbound SMTP, jadi Gmail SMTP dari
backend production selalu timeout. Jalur yang tidak diblokir adalah
HTTPS API penyedia email transaksional; kode memakai Brevo bila
`BREVO_API_KEY` terisi, SMTP tetap fallback bila kosong.

Aktivasi (sekali, oleh pemilik akun):

1. Buat akun gratis di brevo.com.
2. Verifikasi sender: menu Senders & IP → Add a sender → isi email
   pengirim, klik tautan verifikasi yang dikirim ke email itu.
   Tanpa domain sendiri pun bisa, cukup email terverifikasi.
3. Buat API key: Settings → SMTP & API → API Keys → Generate.
4. Di Railway → service backend → Variables, isi:
   - `BREVO_API_KEY` = API key dari langkah 3 (rahasia; jangan masuk
     repo/chat/frontend).
   - `MAIL_FROM` = `Rent-Go <email-sender-terverifikasi>`.
   Variabel SMTP lama boleh dihapus agar tidak membingungkan.
5. Redeploy backend (Deploy pada perubahan Variables).
6. Uji asli: register akun baru dengan email yang bisa dibuka →
   email verifikasi harus sampai → klik tautan → login. Ulangi untuk
   lupa password → email reset sampai. Cek juga folder spam.
   Bila gagal, log Railway menampilkan `[mailer] ... via Brevo: ...`
   dengan status HTTP Brevo (401 = key salah, 400 = sender belum
   terverifikasi).

Issue #28 baru ditutup setelah uji email asli di langkah 6 berhasil.

## Catatan

- Railway memakai trial credit/plan berbayar; pantau usage dan matikan service bila tidak dipakai.
- Rate limit backend in-memory: konsisten untuk satu instance (keadaan
  saat ini). Bila diskalakan >1 instance, pindahkan counter ke
  penyimpanan bersama — lihat `docs/OPERASIONAL.md`.
- Rollback: Railway/Vercel menyimpan deploy sebelumnya (Rollback/Redeploy
  di dashboard). Migrasi database tidak otomatis mundur; periksa
  perubahan skema sebelum deploy yang memuat migrasi baru.
