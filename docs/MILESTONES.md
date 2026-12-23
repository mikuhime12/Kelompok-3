# Milestone Proyek SRK (Rent-Go)

Halaman ini merangkum milestone pengembangan. Milestone yang sama juga dibuat di tab **Issues → Milestones** GitHub agar issue bisa dikelompokkan dan dilacak kemajuannya.

## M1 — Fondasi & Autentikasi ✅ Selesai

- Struktur repo: frontend React + Vite (`frontend/`) dan backend Express (`backend/`) di branch `feat/perbarui-fe` (`main` masih struktur lama)
- Register & login dengan role (client, admin), sesi tersimpan di database
- Skema PostgreSQL + migrasi + seed di Supabase
- CI dasar (lint, build, tes backend) lewat GitHub Actions

## M2 — Katalog & Pemesanan ✅ Selesai

- Daftar armada dengan pencarian & filter (stok dicek server)
- Pemesanan nyata ke server: cek harga (quote), konfirmasi, anti dobel (idempotency)
- Riwayat pesanan di akun dan pembatalan
- Cek status & batalkan pesanan tanpa akun (nomor pesanan + kode akses)
- Lokasi hub dengan peta Leaflet per hub
- Dashboard admin: statistik, CRUD kendaraan, ubah status booking, ubah role pengguna
- Foto kendaraan di Supabase Storage

## M3 — Perbaikan UX & Keamanan ✅ Selesai di `feat/perbarui-fe`

- [x] Halaman admin menjadi route tersendiri `/admin` (bukan modal)
- [x] Verifikasi email saat pendaftaran + reset/ganti password
- [x] Peta terpadu semua hub (`GET /api/locations/map`, Leaflet/OpenStreetMap)
- [x] Sinkronisasi `API_CONTRACT.md`, `DATABASE.md`, README dengan implementasi (#32)
- [ ] Perbarui deskripsi repo GitHub agar sesuai proyek SRK (manual oleh pemilik repo di Settings; masih tertulis website upload light novel)
- [x] Audit FE/BE #44–#48 sisi kode: SPA fallback, test frontend, keamanan sesi/token, expiry + pembayaran teraudit, operasional (logging/audit/Sentry no-op/health/rate limit)

Catatan: akun bawaan `admin`/`admin` tetap dipakai apa adanya sesuai
keputusan pemilik (tidak diklaim sudah diamankan).

## M4 — Deployment & Monitoring 🎯 Sisi kode siap, akun deploy menunggu pemilik

- [x] Konfigurasi Vercel (`frontend/vercel.json`) + Render (`render.yaml`) + panduan `docs/DEPLOY.md`
- [x] Sentry frontend + backend sisi kode via DSN env (no-op bila kosong)
- [x] Dokumentasi deploy & variabel lingkungan (`docs/DEPLOY.md`, `.env.example`)
- [ ] Buat project Vercel/Render/Supabase/Sentry, isi env rahasia, smoke test production (pemilik repo; issue #33)
- [ ] Push manual workflow usulan `docs/ci-usulan/` (CI branch fitur + test FE + coverage + audit; CD menghentikan GitHub Pages) oleh pemilik repo
- [ ] Putuskan branch deploy final / merge `feat/perbarui-fe` ke `main`
