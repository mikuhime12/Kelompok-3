# Milestone Proyek SRK (Rent-Go)

Halaman ini merangkum milestone pengembangan. Milestone yang sama juga dibuat di tab **Issues → Milestones** GitHub agar issue bisa dikelompokkan dan dilacak kemajuannya.

## M1 — Fondasi & Autentikasi ✅ Selesai

- Struktur repo: frontend React + Vite (`src/`) dan backend Express (`backend/`)
- Register & login dengan role (client, perental, admin), sesi tersimpan di database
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

## M3 — Perbaikan UX & Keamanan 🎯 Berjalan

- [ ] Halaman admin menjadi halaman/route tersendiri, bukan modal yang menimpa halaman client
- [ ] Verifikasi email saat pendaftaran (akun tidak langsung aktif sebelum email terverifikasi)
- [ ] Peta terpadu semua hub dalam satu peta (endpoint `GET /api/locations/map` + komponen peta gabungan)
- [ ] Sinkronisasi `API_CONTRACT.md` dengan implementasi backend saat ini
- [ ] Perbarui deskripsi repo agar sesuai proyek SRK

## M4 — Deployment & Monitoring ⏳ Berikutnya

- [ ] Deploy frontend ke Vercel dan backend ke Render (saat ini CD masih ke GitHub Pages)
- [ ] Monitoring error dengan Sentry untuk frontend dan backend
- [ ] Dokumentasi cara deploy & variabel lingkungan yang dibutuhkan
- [ ] Ulasan keamanan sebelum rilis: rate limiting, cookie sesi, dan hak akses Storage
