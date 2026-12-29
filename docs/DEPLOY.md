# Deploy Rent-Go: Vercel (frontend) + Render (backend) + Supabase (database)

Panduan deploy production untuk Tugas 6 (T61): setiap merge ke `main`
ter-deploy otomatis ke cloud publik gratis lewat pipeline CD
(`.github/workflows/cd.yml`). Langkah di panduan ini membutuhkan akun
Vercel/Render/Supabase milik pemilik dan pengisian env rahasia di
dashboard masing-masing — nilai rahasia tidak pernah ditulis di repo
atau chat.

Target final keputusan pemilik: frontend **Vercel**, backend **Render**,
database + storage **Supabase**. Urutan wajib: backend dulu, frontend
menyusul, lalu kembali ke backend untuk mengisi domain frontend
(langkah 4).

## 1. Supabase (database + storage)

1. Pakai project Supabase yang sudah ada (database tim). Ambil
   connection string di **Project Settings > Database**: pakai
   **Session pooler** (port 5432). Tambahkan `?sslmode=verify-full`
   di akhir URL bila belum ada.
2. Unduh CA database di **Project Settings > Database > SSL
   Configuration**; isi PEM-nya nanti ke env Render `DB_CA_CERT`
   (jangan commit file CA).
3. Pastikan bucket Storage **`vehicle-photos`** ada dan public.
4. Catat `SUPABASE_URL` (URL project) dan kunci **service_role**
   (rahasia, hanya env backend Render).

Migrasi tidak perlu dijalankan manual: start command Render
(`render.yaml`) menjalankan `npm run migrate-up` sebelum server start.
Seed awal hanya sekali bila database production masih kosong, dari
lokal dengan `DATABASE_URL` production di terminal sementara.

## 2. Backend (Render)

1. Daftar/masuk [render.com](https://render.com) dengan akun GitHub.
2. **New > Blueprint**, pilih repo `mikuhime12/Kelompok-3`, branch
   `main`. Render membaca `render.yaml` di root repo dan membuat Web
   Service **`rent-go-backend`** (Root Directory `backend`, build
   `npm ci --omit=dev`, start `npm run migrate-up && npm start`,
   health check `/readyz`).
   Alternatif manual: **New > Web Service** dengan pengaturan yang
   sama persis seperti `render.yaml`.
3. Catat URL service, bentuknya `https://rent-go-backend-xxxx.onrender.com`.
4. Isi Environment Variables (yang bertanda `sync: false` di
   `render.yaml` memang harus diisi manual di dashboard; nilai hanya
   di dashboard Render, jangan pernah di repo/chat):

   | Nama | Isi |
   | --- | --- |
   | `NODE_ENV` | `production` (sudah dari blueprint) |
   | `DATABASE_URL` | connection string Supabase Session pooler port 5432 + `?sslmode=verify-full` |
   | `DB_CA_CERT` | isi PEM CA Supabase |
   | `SESSION_SECRET` | string acak minimal 32 karakter |
   | `SESSION_SAME_SITE` | `none` (sudah dari blueprint) |
   | `SESSION_COOKIE_SECURE` | `true` (sudah dari blueprint) |
   | `TRUST_PROXY` | `1` (sudah dari blueprint) |
   | `FRONTEND_ORIGIN` | sementara `https://example.invalid`, diperbaiki langkah 4 |
   | `APP_BASE_URL` | sama seperti `FRONTEND_ORIGIN` |
   | `SUPABASE_URL` | URL project Supabase |
   | `SUPABASE_SERVICE_ROLE_KEY` | kunci service_role Supabase |
   | `SUPABASE_BUCKET` | `vehicle-photos` (sudah dari blueprint) |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | server email untuk verifikasi/reset password |
   | `MAIL_FROM` | alamat pengirim email |
   | `SENTRY_DSN` | opsional; kosong = Sentry nonaktif |
   | `SENTRY_ENVIRONMENT` | `production` (sudah dari blueprint) |

   `SESSION_SAME_SITE=none` + `SESSION_COOKIE_SECURE=true` wajib agar
   cookie login tersimpan lintas domain Vercel ↔ Render (HTTPS).
   `PORT` jangan diisi — Render menyuntikkannya sendiri dan backend
   membacanya dari env.
5. Deploy pertama dari dashboard Render, lalu buka
   `<url-backend>/readyz` — harus `200` (database menjawab).
6. Ambil **Deploy Hook**: service `rent-go-backend` > **Settings >
   Deploy Hook**, salin URL-nya. URL ini rahasia; nanti disimpan
   sebagai secret GitHub `RENDER_DEPLOY_HOOK` (langkah 5).
7. Matikan auto-deploy Git bawaan Render untuk branch `main`
   (**Settings > Auto-Deploy: Off**) agar pipeline CD menjadi pemicu
   tunggal dan tidak ada deploy ganda.

## 3. Frontend (Vercel)

1. Daftar/masuk [vercel.com](https://vercel.com) dengan akun GitHub.
2. **Add New > Project**, import repo `mikuhime12/Kelompok-3`.
3. **Root Directory: `frontend`**, production branch `main`.
   `frontend/vercel.json` (rewrite SPA + headers) terbaca otomatis.
4. Environment Variables (Production):

   | Nama | Isi |
   | --- | --- |
   | `VITE_API_URL` | URL backend Render langkah 2.3 (HTTPS, tanpa `/` di akhir) |
   | `VITE_WHATSAPP_NUMBER` | opsional, nomor WhatsApp resmi |
   | `VITE_SENTRY_DSN` | opsional |

5. **Deploy**, catat domain `https://<nama>.vercel.app`.
6. Buat Deploy Hook: **Settings > Git > Deploy Hooks**, nama
   `cd-main`, branch `main`, salin URL-nya (rahasia; secret GitHub
   `VERCEL_DEPLOY_HOOK`).
7. Matikan auto-deploy production Git untuk `main` bila opsinya ada,
   agar CD menjadi pemicu tunggal.

## 4. Sambungkan domain frontend ke backend

1. Di Render, set `FRONTEND_ORIGIN` dan `APP_BASE_URL` = domain Vercel
   persis (HTTPS, tanpa path, tanpa `/` di akhir).
2. Redeploy backend (Manual Deploy di dashboard Render, atau picu
   deploy hook-nya).
3. Buka domain Vercel: katalog dan peta harus tampil dari API Render.

## 5. Aktifkan pipeline CD (T61)

1. GitHub repo > **Settings > Secrets and variables > Actions**,
   tambahkan dua secret:

   | Secret | Nilai |
   | --- | --- |
   | `RENDER_DEPLOY_HOOK` | URL deploy hook Render langkah 2.6 |
   | `VERCEL_DEPLOY_HOOK` | URL deploy hook Vercel langkah 3.6 |

2. Salin CD usulan menjadi workflow aktif dari root repo lokal
   (prompt PowerShell harus berakhir `\Kelompok-3>`):

   ```powershell
   cd "C:\Users\MyBook Hype AMD\Downloads\Kelompok-3"
   Copy-Item docs\ci-usulan\cd.yml .github\workflows\cd.yml -Force
   git add .github/workflows/cd.yml
   git commit -m "ci(cd): deploy otomatis ke Render + Vercel saat push main (T61)"
   git push origin main
   ```

   Jangan `git add .` (berisiko ikut mem-push `.env`). Push ini
   memicu run CD pertama: job `Deploy backend ke Render` mem-POST
   deploy hook Render, lalu job `Deploy frontend ke Vercel` mem-POST
   deploy hook Vercel. Bila secret kosong, job gagal eksplisit dengan
   pesan nama secret yang belum diatur.
3. Cek tab **Actions**: run CD harus hijau kedua job-nya.
4. Uji siklus T61: buat PR kecil (mis. ubah teks README), merge ke
   `main`, pastikan run CD hijau dan versi online di Vercel/Render
   ikut terbarui. Dokumentasikan untuk laporan T61.

CI (`.github/workflows/ci.yml`) tidak berubah: tetap menguji setiap
push/PR. CD hanya memicu deploy; build dan test tetap urusan CI dan
platform hosting.

## 6. Smoke test production

- [ ] `<url-backend>/readyz` 200; log Render menampilkan baris JSON
      `server_started` dan `database_connected`.
- [ ] Domain Vercel: katalog kendaraan + peta hub tampil.
- [ ] Register -> email verifikasi masuk -> login client berhasil.
- [ ] Login admin mengarah ke `/admin`; refresh `/admin` tidak 404.
- [ ] Booking client muncul di dashboard admin; status pembayaran
      bisa diubah admin.
- [ ] Unggah foto kendaraan dari form admin tampil di katalog.
- [ ] Ekspor laporan admin (Excel/PDF) berfungsi.

## Catatan

- Render free tier: service tidur setelah idle; request pertama bisa
  lambat (cold start) — normal untuk demo/tugas.
- Rollback: Render/Vercel menyimpan deployment sebelumnya; rollback
  dari dashboard masing-masing bila versi baru bermasalah.
- `render.yaml` adalah sumber konfigurasi backend; ubah di repo,
  bukan hanya di dashboard, agar konsisten.
