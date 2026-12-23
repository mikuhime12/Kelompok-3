# Catatan Audit Kekurangan FE & BE — Rent-Go (Kelompok-3)

Audit 23 Desember 2026, basis branch `feat/perbarui-fe` head `63355e3`
(admin lengkap, peta terpadu, `api.test.http`, `npm run test:api`).
Pembanding: `main` `9392738` masih struktur lama (root `src/`), jadi
`feat/perbarui-fe` dan `main` berbeda struktur — memilih branch deploy
adalah keputusan yang harus diambil sebelum rilis (lihat issue #33).
Audit dari pembacaan kode; lint/build/test tidak dijalankan ulang pada
audit ini (hasil verifikasi sebelumnya: lint bersih, build OK, backend
21/21, test API 37/37).

## Issue hasil audit

| Issue | Isi | Prioritas |
|---|---|---|
| [#44](https://github.com/mikuhime12/Kelompok-3/issues/44) | FE penghalang deploy: SPA fallback `/admin`, `VITE_API_URL`, tautan dummy, dependensi backend di FE | Wajib sebelum deploy |
| [#45](https://github.com/mikuhime12/Kelompok-3/issues/45) | FE kualitas: test, Error Boundary, sesi 401, UI kit ungu/hijau, aksesibilitas, performa, SEO | Penting |
| [#46](https://github.com/mikuhime12/Kelompok-3/issues/46) | BE keamanan: admin/admin aktif, sesi production, SSL DB, token booking | Wajib sebelum deploy |
| [#47](https://github.com/mikuhime12/Kelompok-3/issues/47) | BE booking pending mengunci stok + pembayaran manual tanpa audit | Wajib sebelum deploy bisnis |
| [#48](https://github.com/mikuhime12/Kelompok-3/issues/48) | BE operasional: observability, rate limit, validasi, CI/coverage, Render | Penting |

Issue lama yang terkait (tidak diduplikat, diberi komentar pembaruan):
#27 + sub #34–#37 (panel admin — sudah selesai di branch ini, belum
merge/uji refresh), #28 (verifikasi email — sekalian reset/ganti
password), #31 (peta terpadu — sudah dikerjakan di branch ini),
#32 (sinkronisasi dokumentasi — temuan audit menambah daftar),
#33 (deploy Vercel+Render+Sentry — checklist pra-deploy).

## Ringkasan kekurangan

### Frontend — wajib sebelum deploy
1. Refresh `/admin` berpotensi 404 (tanpa SPA fallback; routing manual
   belum memperhitungkan base path sub-path).
2. `VITE_API_URL` kosong diam-diam memakai `localhost:3000`.
3. Nomor WhatsApp dummy dan tautan footer placeholder.
4. Dependensi backend (bcrypt/express/pg/dll) ikut di `frontend/package.json`.

### Frontend — penting/perbaikan
Tidak ada test frontend; tanpa Error Boundary; sesi 401/kedaluwarsa
belum ditangani global; warna ungu vs hijau belum satu sistem; dark
mode rapuh (override class Tailwind); aksesibilitas dialog admin dan
kontras teks kecil; Leaflet masuk bundle awal; validasi auth lemah;
SEO/PWA minimal; dead code (`App.css`, aset tak terpakai).

### Backend — wajib sebelum deploy
1. Akun bawaan `admin`/`admin` aktif dan tidak bisa diganti lewat
   aplikasi; README mengklaim sebaliknya (provisioning yang tidak ada).
2. Keamanan sesi bergantung `NODE_ENV=production` (secret placeholder
   lolos cek, trust proxy/cookie secure bisa mati diam-diam).
3. Booking pending menahan stok selamanya tanpa expiry/verifikasi.
4. Pembayaran manual tanpa audit/state machine; angka `paidRevenue`
   bisa fiktif (termasuk booking cancelled dan penandaan otomatis
   migrasi 1798).
5. Jalur migrasi Render belum terbukti (node-pg-migrate di
   devDependencies, `--envPath .env`, tanpa render.yaml/engines).
6. SSL database tanpa verifikasi sertifikat.
7. Idempotency-Key global + token booking plaintext via query string.

### Backend — penting/perbaikan
Belum ada verifikasi email/reset password (#28); lockout suspend admin
terakhir; CSRF hanya cek Origin, tanpa security headers/no-store; rate
limit in-memory; validasi yang diam-diam mengabaikan input salah;
overflow integer uang; logging/Sentry/audit log minim; upload foto
bucket public + EXIF + tanpa timeout; rollback migrasi destruktif;
dokumentasi tertinggal (#32); CI hanya untuk main, tanpa coverage/
npm audit/Dependabot.

## Yang sudah bagus (tidak perlu diperbaiki)

- FE: API layer terpusat + cookie sesi (token tidak di localStorage),
  request bisa dibatalkan + debounce, admin permission-based dan
  lazy-loaded, booking matang (quote server, idempotency, field error),
  state loading/error/empty lengkap, aksesibilitas modal client kuat,
  responsif + dark mode, peta Leaflet/OSM gratis, ekspor Excel/PDF
  tanpa dependensi besar.
- BE: query terparameterisasi (anti SQL injection), sesi httpOnly +
  regenerasi ID + cek role/status per request, CORS allowlist, harga
  dihitung server + lock stok anti double-booking, izin admin
  per-endpoint, upload cek magic bytes, RLS Supabase terkunci, CI
  backend dengan PostgreSQL + migrate/seed/test dari DB kosong,
  21 test + test API 37 request semua endpoint.

## Urutan pengerjaan yang disarankan

1. #46 (amankan admin + konfigurasi production) dan #44 (SPA fallback
   + env + tautan dummy) — penghalang deploy.
2. Putuskan branch deploy dan selesaikan #33 (Vercel/Render/Sentry).
3. #47 sebelum menerima booking publik sungguhan.
4. #45 dan #48 sebagai peningkatan kualitas berikutnya.
5. Tutup #27/#31 setelah merge ke branch utama dan uji refresh `/admin`
   di hasil deploy (keputusan tim).

## Pembaruan 23 Desember 2026 — keputusan pemilik soal admin bawaan

Item keamanan lain #46 (sesi production, SSL DB, token booking) sudah
selesai di commit `db42cb3`. Untuk kredensial admin, pemilik memutuskan
tetap memakai akun bawaan `admin/admin` apa adanya di lokal maupun
production: pemaksaan ganti password dan penonaktifan otomatis akun
bawaan dibatalkan, ganti password menjadi opsi sukarela, dan
provisioning akun admin tambahan bersifat opsional tanpa mengubah akun
bawaan. Kredensial bawaan ini tidak diklaim sudah diamankan; issue #46
tidak ditutup atas dasar klaim tersebut.

## Pembaruan 23 Desember 2026 — status penyelesaian audit

Sisi kode issue audit sudah dikerjakan di `feat/perbarui-fe`:

- #44 (penghalang deploy FE) dan #45 (kualitas FE): selesai di commit
  `070489b` dan `bf25328` (SPA fallback, `VITE_API_URL` eksplisit, tautan
  dummy dihapus, dependensi backend di FE dihapus, test frontend, Error
  Boundary, sesi 401 global, token warna hijau, aksesibilitas).
- #46 (keamanan BE) dan #28 (verifikasi email): selesai di `db42cb3`,
  dengan keputusan pemilik di `7fc4f6e` bahwa akun bawaan `admin/admin`
  tetap apa adanya (lihat bagian keputusan pemilik di atas).
- #47 (expiry + pembayaran teraudit): selesai di `756e286`
  (`docs/PEMBAYARAN-DAN-EXPIRY.md`).
- #48 (operasional BE): logging terstruktur + request-id, audit log
  admin (migrasi 1803), Sentry no-op FE+BE, health `/healthz`+`/readyz`,
  graceful shutdown, rate limit quote/katalog/admin/upload, validasi
  tidak diam-diam (filter 400, izin tak dikenal 422, URL foto HTTPS,
  pickupAt maks 365 hari), CORS 403, security headers + no-store,
  upload timeout/placeholder/EXIF/orphan, kesiapan Render
  (`node-pg-migrate` di dependencies, `scripts/migrate.js`, engines,
  `render.yaml`, seed production tidak menimpa), dead code FE dihapus,
  Dependabot aktif. Rincian: `docs/OPERASIONAL.md`.
- #32 (dokumentasi): README, `backend/API_CONTRACT.md`,
  `frontend/API_CONTRACT.md`, `backend/DATABASE.md`, `docs/MILESTONES.md`
  disinkronkan. Sisa manual pemilik: deskripsi repo GitHub.
- #33 (deploy): sisi kode siap (`render.yaml`, `docs/DEPLOY.md`, Sentry
  no-op). Sisa pemilik: akun Vercel/Render/Supabase/Sentry, env rahasia,
  smoke test production, keputusan branch deploy.

Sisa yang memang menunggu pemilik repo: push manual workflow usulan
`docs/ci-usulan/` (Muse GitHub App tidak punya izin Workflows),
deskripsi repo, akun/env deploy, dan keputusan merge ke `main`.
