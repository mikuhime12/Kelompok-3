# Deploy Rent-Go: Vercel (frontend) + Render (backend) + Supabase (database)

Status: **sisi kode siap** (issue #33). Deploy itu sendiri membutuhkan akun
Vercel/Render/Supabase/Sentry milik pemilik dan pengisian env rahasia di
dashboard masing-masing — langkah manualnya persis di bawah. Jangan klaim
ter-deploy sebelum smoke test langkah 5 lulus di URL production.

Branch yang di-deploy: `feat/perbarui-fe` (struktur `frontend/` +
`backend/`), kecuali tim memutuskan merge ke `main` lebih dulu. Urutan
penting karena frontend dan backend saling butuh URL satu sama lain.

Keputusan pemilik yang berlaku: akun bawaan `admin`/`admin` tetap dipakai
apa adanya di lokal maupun production (tanpa pemaksaan ganti password).
Kredensial itu tidak diklaim sudah diamankan; ganti password tersedia
sebagai opsi sukarela di menu **Ganti Password**.

## 1. Database + Storage (Supabase)

1. Buat project Supabase. Ambil connection string **Session pooler**
   (port 5432): Project Settings → Database → Connection string. Tambahkan
   `?sslmode=verify-full` di akhir — ini nilai `DATABASE_URL`.
2. Unduh sertifikat CA: Project Settings → Database → SSL Configuration.
   Isi PEM-nya ke env Render `DB_CA_CERT` (jangan commit file CA).
   Tanpa CA yang cocok koneksi SSL ditolak — itu disengaja.
   `DB_SSL_ALLOW_NO_VERIFY=true` hanya fallback eksplisit, tidak disarankan.
3. Storage → buat bucket `vehicle-photos`, centang **Public bucket**
   (foto kendaraan memang publik).
4. Project Settings → API: catat `SUPABASE_URL` dan kunci
   **service_role** (rahasia, hanya env backend Render).

Migrasi tidak perlu dijalankan manual dari lokal: `render.yaml`
menjalankan `npm run migrate-up` sebelum server start, dan
`node-pg-migrate` sudah di `dependencies`. Seed data awal sekali saja
setelah deploy pertama (dari lokal dengan `DATABASE_URL` production di
`backend/.env`, atau Render Shell bila tersedia):

```bash
cd backend && npm run seed
```

Seed mode production tidak menimpa data yang sudah ada (edit admin aman);
hanya baris yang belum ada yang ditambahkan.

## 2. Backend (Render)

1. Render Dashboard → New → **Blueprint** → pilih repo Kelompok-3,
   branch deploy. `render.yaml` di root mengatur sisanya (rootDir
   `backend`, build `npm ci --omit=dev`, start migrasi + server,
   health check `/readyz`).
2. Isi env yang diminta dashboard (`sync: false`):
   - `DATABASE_URL` (langkah 1.1) dan `DB_CA_CERT` (langkah 1.2)
   - `SESSION_SECRET`: acak ≥ 32 karakter, mis. hasil
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
     Placeholder ditolak backend.
   - `FRONTEND_ORIGIN` + `APP_BASE_URL`: sementara isi domain Vercel yang
     direncanakan, diperbaiki persis di langkah 4.
   - SMTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`,
     `SMTP_PASS`, `MAIL_FROM` — wajib agar verifikasi email/reset
     password terkirim di production.
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (langkah 1.4).
   - `SENTRY_DSN` (opsional, langkah 6); kosong = Sentry no-op.
   `NODE_ENV=production`, `SESSION_SAME_SITE=none`,
   `SESSION_COOKIE_SECURE=true`, `TRUST_PROXY=1` sudah diatur blueprint —
   wajib supaya login tersimpan lintas domain Vercel ↔ Render.
3. Catat URL backend, mis. `https://rent-go-backend.onrender.com`.
   Verifikasi: buka `<url>/readyz` → `{"data":{"status":"ready",...}}`
   dan `<url>/` → teks backend aktif. `/healthz` = liveness tanpa DB.

## 3. Frontend (Vercel)

1. Vercel → Add New Project → import repo Kelompok-3.
2. **Root Directory: `frontend`**, framework Vite (terdeteksi otomatis),
   production branch = branch deploy. `VITE_BASE_PATH` dikosongkan
   (itu hanya untuk GitHub Pages).
3. Environment Variables:
   - `VITE_API_URL` = URL backend Render (HTTPS, tanpa `/` di akhir).
     Kosong/bukan HTTPS/localhost membuat aplikasi production menolak
     request dengan pesan konfigurasi eksplisit.
   - `VITE_SENTRY_DSN` (opsional, langkah 6).
   - `VITE_WHATSAPP_NUMBER` (opsional; kosong = tombol bantuan disembunyikan).
   Semua `VITE_*` terlihat publik di browser — jangan isi rahasia.
4. `frontend/vercel.json` sudah berisi rewrite SPA modern + security
   headers, jadi refresh langsung di `/admin` tidak 404 dan aset statis
   tidak tertelan fallback.

## 4. Sambungkan keduanya

1. Di Render, set `FRONTEND_ORIGIN` dan `APP_BASE_URL` = domain Vercel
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
- [ ] `<url-backend>/readyz` 200; log Render menampilkan baris JSON
      terstruktur dengan `requestId`.

## 6. Sentry (opsional, sisi kode sudah siap)

1. Buat dua project Sentry (platform Node.js dan React/JavaScript),
   ambil DSN masing-masing. DSN tidak ditulis di repo.
2. Backend: isi `SENTRY_DSN` di Render. Frontend: isi
   `VITE_SENTRY_DSN` di Vercel lalu redeploy.
3. Kosong/tidak valid = no-op total. Error 500 backend, error render
   frontend (Error Boundary), dan error global browser terkirim sebagai
   event envelope; secret disaring dari konteks (`backend/lib/logger.js`).

## 7. Workflow GitHub

- `.github/workflows/ci.yml` + `cd.yml` usulan ada di `docs/ci-usulan/`
  dan harus di-push manual pemilik repo (Muse GitHub App tidak punya
  izin Workflows) — perintah persis di `docs/ci-usulan/README.md`.
  Usulan CD menghentikan deploy GitHub Pages otomatis agar tidak ada dua
  deployment frontend berbeda isi; deploy production lewat Vercel +
  Render di atas.
- Dependabot (`.github/dependabot.yml`) sudah aktif untuk PR pembaruan
  dependensi mingguan.

## Catatan

- Paket free Render tidur saat idle; request pertama bisa lambat ~1 menit.
- Rate limit backend in-memory: konsisten untuk satu instance (keadaan
  saat ini). Bila diskalakan >1 instance, pindahkan counter ke
  penyimpanan bersama — lihat `docs/OPERASIONAL.md`.
- Rollback: Render/Vercel menyimpan deploy sebelumnya (Rollback/Redeploy
  di dashboard). Migrasi database tidak otomatis mundur; periksa
  perubahan skema sebelum deploy yang memuat migrasi baru.
