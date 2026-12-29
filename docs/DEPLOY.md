# Deploy Rent-Go: Vercel (frontend) + Railway (backend) + Supabase (database)

Status: **sisi kode siap** (issue #33, Tugas 6/T61). Deploy itu sendiri
membutuhkan akun Vercel/Railway/Supabase milik pemilik dan pengisian env
rahasia di dashboard masing-masing — langkah manualnya persis di bawah.
Jangan klaim ter-deploy sebelum smoke test langkah 6 lulus di URL
production.

Target final keputusan pemilik: frontend **Vercel**, backend **Railway**
(bukan Render; `render.yaml` lama tidak dipakai lagi). Branch yang
di-deploy production: **`main`**. Urutan penting karena frontend dan
backend saling butuh URL satu sama lain: backend dulu, lalu frontend,
lalu perbarui `FRONTEND_ORIGIN` backend.

Kredensial admin bawaan tetap dipakai apa adanya atas keputusan pemilik
(tanpa pemaksaan ganti password) dan tidak diklaim sudah diamankan;
ganti password tersedia sebagai opsi sukarela di menu **Ganti Password**.

## 1. Database + Storage (Supabase)

Database Supabase yang sudah dipakai lokal bisa dipakai juga untuk
production, atau buat project baru khusus production (lebih bersih).
Bila password database pernah terlihat di screenshot, rotasi dulu di
dashboard Supabase lalu pakai password baru di semua tempat.

1. Project Settings → Database → Connection string: ambil **Session
   pooler** (port 5432). Tambahkan `?sslmode=verify-full` di akhir —
   ini nilai `DATABASE_URL`.
2. Project Settings → Database → SSL Configuration: unduh sertifikat
   CA, isi PEM-nya ke env Railway `DB_CA_CERT` (jangan commit file CA).
   Tanpa CA yang cocok koneksi SSL ditolak — itu disengaja.
   `DB_SSL_ALLOW_NO_VERIFY=true` hanya fallback eksplisit, tidak
   disarankan untuk production.
3. Storage → buat bucket `vehicle-photos`, centang **Public bucket**
   (foto kendaraan memang publik).
4. Project Settings → API: catat `SUPABASE_URL` dan kunci
   **service_role** (rahasia, hanya env backend Railway).

Migrasi tidak perlu dijalankan manual: start command Railway
(`backend/railway.json`) menjalankan `npm run migrate-up` sebelum
server start, dan `node-pg-migrate` sudah di `dependencies`. Seed data
awal sekali saja setelah deploy pertama (dari lokal dengan
`DATABASE_URL` production di `backend/.env`):

```powershell
cd "C:\Users\MyBook Hype AMD\Downloads\Kelompok-3\backend"
npm run seed
```

Seed mode production tidak menimpa data yang sudah ada (edit admin
aman); hanya baris yang belum ada yang ditambahkan.

## 2. Backend (Railway)

1. Daftar/masuk [railway.com](https://railway.com) dengan akun GitHub.
   Paket trial/free cukup untuk tugas ini; perhatikan sisa kredit.
2. **New Project** → **Deploy from GitHub repo** → pilih repo
   `mikuhime12/Kelompok-3`. Bila Railway membuat service otomatis,
   buka service itu; ganti namanya menjadi **`rent-go-backend`**
   (nama ini dipakai workflow CD).
3. Service → **Settings**:
   - **Root Directory**: `/backend`
   - **Config-as-code path** (bila diminta): `/backend/railway.json`
     — file ini mengatur build `npm ci --omit=dev`, start
     `npm run migrate-up && npm start`, dan healthcheck `/readyz`.
   - **Networking → Generate Domain** agar dapat URL publik
     `https://rent-go-backend-xxxx.up.railway.app`. Catat URL ini.
   - Matikan **auto-deploy** dari integrasi Git untuk branch `main`
     (Settings → Source), karena pemicu deploy production adalah
     workflow CD GitHub Actions (langkah 5), supaya tidak deploy ganda.
4. Service → **Variables**, isi persis nama-nama ini (nilai rahasia
   hanya di dashboard Railway, jangan pernah di repo/chat):

   | Variabel | Nilai |
   |---|---|
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | connection string Session pooler langkah 1.1 |
   | `DB_CA_CERT` | isi PEM CA Supabase langkah 1.2 |
   | `SESSION_SECRET` | acak ≥ 32 karakter, mis. hasil `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`; placeholder ditolak backend |
   | `SESSION_SAME_SITE` | `none` |
   | `SESSION_COOKIE_SECURE` | `true` |
   | `TRUST_PROXY` | `1` |
   | `FRONTEND_ORIGIN` | sementara domain Vercel yang direncanakan, diperbaiki persis di langkah 4 |
   | `APP_BASE_URL` | sama dengan `FRONTEND_ORIGIN` |
   | `SUPABASE_URL` | langkah 1.4 |
   | `SUPABASE_SERVICE_ROLE_KEY` | langkah 1.4 (rahasia) |
   | `SUPABASE_BUCKET` | `vehicle-photos` |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | akun SMTP pengirim; wajib agar verifikasi email/reset password terkirim di production |
   | `SENTRY_DSN` | opsional; kosong = Sentry no-op |
   | `SENTRY_ENVIRONMENT` | `production` |

   `SESSION_SAME_SITE=none` + `SESSION_COOKIE_SECURE=true` wajib supaya
   cookie login tersimpan lintas domain Vercel ↔ Railway (HTTPS).
   `PORT` jangan diisi — Railway menyuntikkannya sendiri dan backend
   membacanya dari env.
5. Deploy pertama: klik **Deploy** di dashboard Railway (atau push ke
   `main` setelah workflow CD aktif). Tunggu healthcheck `/readyz`
   hijau, lalu verifikasi manual:
   - `<url-backend>/readyz` → `{"data":{"status":"ready",...}}`
   - `<url-backend>/` → teks backend aktif
   - `/healthz` = liveness tanpa database.
6. Buat **project token** untuk workflow CD: Project → **Settings →
   Tokens** → buat token untuk environment **production**. Simpan
   nilainya untuk langkah 5 (jangan ditulis di repo).

## 3. Frontend (Vercel)

1. Daftar/masuk [vercel.com](https://vercel.com) dengan akun GitHub.
2. **Add New → Project** → import repo `mikuhime12/Kelompok-3`.
3. **Root Directory: `frontend`**, framework Vite (terdeteksi
   otomatis), production branch = `main`. `VITE_BASE_PATH`
   dikosongkan (itu hanya untuk GitHub Pages lama).
4. **Environment Variables** (Production):

   | Variabel | Nilai |
   |---|---|
   | `VITE_API_URL` | URL backend Railway langkah 2.3 (HTTPS, tanpa `/` di akhir) |
   | `VITE_WHATSAPP_NUMBER` | opsional; kosong = tombol bantuan disembunyikan |
   | `VITE_SENTRY_DSN` | opsional; kosong = Sentry frontend no-op |

   Kosong/bukan HTTPS/localhost pada `VITE_API_URL` membuat aplikasi
   production menolak request dengan pesan konfigurasi eksplisit.
   Semua `VITE_*` terlihat publik di browser — jangan isi rahasia.
5. `frontend/vercel.json` sudah berisi rewrite SPA + security headers,
   jadi refresh langsung di `/admin` tidak 404.
6. Klik **Deploy**, catat domain production-nya, mis.
   `https://rent-go.vercel.app`.
7. Buat **Deploy Hook**: Project → **Settings → Git → Deploy Hooks**
   → nama `cd-main`, branch `main` → salin URL hook-nya untuk
   langkah 5 (URL ini rahasia, perlakukan seperti token).
8. Matikan auto-deploy production bawaan integrasi Git Vercel untuk
   branch `main` bila opsinya tersedia (Settings → Git), karena
   pemicu tunggalnya workflow CD; preview deployment PR boleh tetap
   menyala.

## 4. Sambungkan keduanya

1. Di Railway, set `FRONTEND_ORIGIN` dan `APP_BASE_URL` = domain
   Vercel persis (mis. `https://rent-go.vercel.app`, tanpa path dan
   tanpa `/` di akhir), lalu redeploy backend. Origin lain ditolak
   CORS dengan 403.
2. Bila env Vercel diubah, redeploy frontend (env Vite dibaca saat
   build).

## 5. Pipeline CD (GitHub Actions) — inti Tugas 6

Workflow CD yang aktif sekarang masih versi catatan manual. Ganti
dengan versi pemicu deploy di `docs/ci-usulan/cd.yml`. Muse GitHub
App tidak punya izin Workflows, jadi pemilik repo menyalinnya manual
dari checkout lokal branch `main` yang sudah `git pull` terbaru:

```powershell
cd "C:\Users\MyBook Hype AMD\Downloads\Kelompok-3"
Copy-Item docs\ci-usulan\cd.yml .github\workflows\cd.yml -Force
git add .github/workflows/cd.yml
git commit -m "ci(cd): deploy otomatis ke Railway + Vercel saat push main (T61)"
git push origin main
```

Jangan `git add .` (berisiko ikut mem-push `.env`). Push ini sendiri
langsung memicu run CD pertama.

Lalu simpan rahasia pemicu di GitHub repo → **Settings → Secrets and
variables → Actions → New repository secret**:

| Secret | Nilai |
|---|---|
| `RAILWAY_TOKEN` | project token Railway langkah 2.6 |
| `VERCEL_DEPLOY_HOOK` | URL deploy hook Vercel langkah 3.7 |

Cara kerja pipeline (`on: push: branches: [main]`): job pertama
men-deploy backend ke Railway dengan Railway CLI
(`railway up --service rent-go-backend --environment production`),
job kedua memicu deploy hook Vercel. Bila secret belum diatur, job
gagal dengan pesan eksplisit — itu disengaja, bukan deploy diam-diam.

Uji siklus CD sesuai ketentuan T61: buat PR kecil (mis. ubah teks
README) → merge ke `main` → tab **Actions** menunjukkan run **CD**
hijau → versi online di Vercel/Railway ikut terbarui. Dokumentasikan
siklus ini dengan screenshot untuk laporan T61.

## 6. Smoke test production (wajib sebelum link disebar)

- [ ] Halaman client tampil di domain Vercel; katalog + peta hub
      (Leaflet/OpenStreetMap) tampil, data dari database cloud.
- [ ] Register akun baru → email verifikasi sampai → klik tautan →
      login bisa dan sesi tersimpan (cookie lintas domain bekerja).
- [ ] Login admin bawaan langsung masuk dashboard `/admin`.
- [ ] Refresh langsung di `/admin` tidak 404.
- [ ] Buat booking → muncul di admin → tandai pembayaran → konfirmasi.
- [ ] Unggah foto mobil dari admin (menguji bucket Supabase).
- [ ] Ekspor laporan Excel/PDF dari admin.
- [ ] `<url-backend>/readyz` 200; log Railway menampilkan baris JSON
      terstruktur dengan `requestId`.

## 7. Sentry (opsional, sisi kode sudah siap)

1. Buat dua project Sentry (platform Node.js dan React/JavaScript),
   ambil DSN masing-masing. DSN tidak ditulis di repo.
2. Backend: isi `SENTRY_DSN` di Railway. Frontend: isi
   `VITE_SENTRY_DSN` di Vercel lalu redeploy.
3. Kosong/tidak valid = no-op total.

## Catatan

- Railway free/trial berbasis kredit; service bisa berhenti bila
  kredit habis — pantau pemakaian di dashboard sebelum demo.
- Rate limit backend in-memory: konsisten untuk satu instance
  (keadaan saat ini). Bila diskalakan >1 instance, pindahkan counter
  ke penyimpanan bersama — lihat `docs/OPERASIONAL.md`.
- Rollback: Railway/Vercel menyimpan deployment sebelumnya
  (Rollback/Redeploy di dashboard). Migrasi database tidak otomatis
  mundur; periksa perubahan skema sebelum deploy yang memuat migrasi
  baru.
- `render.yaml` di root adalah konfigurasi target lama (Render) dan
  tidak dipakai pada target Vercel + Railway ini.
