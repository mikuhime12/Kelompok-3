# Product Backlog SRK (Rent-Go)

Daftar backlog disusun dari fitur yang ada dan yang direncanakan di repo Kelompok-3.
Format user story: **Sebagai** (peran) **saya ingin** (kebutuhan) **agar** (manfaat).
Prioritas memakai MoSCoW: Must (wajib), Should (penting), Could (bila sempat).
Estimasi dalam story point (skala Fibonacci sederhana).

## Daftar Backlog

| ID | User Story | Prioritas | Estimasi | Status | Issue |
|---|---|---|---|---|---|
| US-01 | Sebagai pengunjung, saya ingin melihat katalog kendaraan agar bisa memilih kendaraan yang akan disewa | Must | 5 | ✅ Selesai | — |
| US-02 | Sebagai client, saya ingin mencari dan memfilter kendaraan (tipe, transmisi, harga, ketersediaan) agar cepat menemukan kendaraan yang sesuai | Must | 5 | ✅ Selesai | — |
| US-03 | Sebagai client, saya ingin mendaftar dan masuk dengan akun agar bisa memesan kendaraan | Must | 5 | ✅ Selesai | — |
| US-04 | Sebagai client, saya ingin memesan kendaraan dengan harga yang dihitung server agar tidak ada selisih harga | Must | 8 | ✅ Selesai | — |
| US-05 | Sebagai client, saya ingin melihat riwayat pesanan dan membatalkannya agar bisa mengelola sewa saya | Must | 5 | ✅ Selesai | — |
| US-06 | Sebagai tamu (tanpa akun), saya ingin mengecek dan membatalkan pesanan dengan nomor pesanan + kode akses agar tetap bisa mengelola pesanan saya | Should | 5 | ✅ Selesai | — |
| US-07 | Sebagai client, saya ingin melihat lokasi hub dan petanya agar tahu tempat pengambilan kendaraan terdekat | Should | 3 | ✅ Selesai | — |
| US-08 | Sebagai perental, saya ingin mengelola kendaraan saya (tambah, ubah, hapus, foto) agar armada yang saya sewakan selalu mutakhir | Must | 8 | ✅ Selesai | — |
| US-09 | Sebagai admin, saya ingin melihat statistik dan mengelola booking serta role pengguna agar operasional rental terkendali | Must | 8 | ✅ Selesai | — |
| US-10 | Sebagai admin, saya ingin halaman admin tersendiri (bukan modal di atas halaman client) agar ruang kerja saya luas dan nyaman | Should | 8 | 🔄 Terbuka | #27 |
| US-11 | Sebagai pengguna baru, saya ingin memverifikasi email saat mendaftar agar akun saya terbukti milik saya dan tidak bisa didaftarkan dengan email palsu | Should | 8 | 🔄 Terbuka | #28 |
| US-12 | Sebagai client, saya ingin melihat semua hub dalam satu peta terpadu agar mudah membandingkan lokasi hub | Could | 5 | ⏳ Backlog | (baru) |
| US-13 | Sebagai developer, saya ingin dokumentasi repo (API_CONTRACT.md dan deskripsi repo) sinkron dengan implementasi agar tidak membingungkan anggota tim | Should | 2 | ⏳ Backlog | (baru) |
| US-14 | Sebagai developer, saya ingin aplikasi ter-deploy otomatis (frontend Vercel, backend Render) dan terpantau errornya (Sentry) agar rilis cepat dan masalah cepat ketahuan | Should | 5 | ⏳ Backlog | (baru) |

## Pemecahan User Story menjadi Issue/Tugas

### US-10 — Halaman admin tersendiri (Issue #27)

- [ ] Buat route `/admin` dengan layout penuh (sidebar + konten), pisahkan dari halaman client
- [ ] Pindahkan tab AdminPanel (statistik, kendaraan, booking, pengguna) menjadi halaman/tab di route admin
- [ ] Batasi akses route admin hanya untuk role admin (guard di frontend, penegakan tetap di backend)
- [ ] Uji: refresh langsung di `/admin` tidak error dan data termuat

### US-11 — Verifikasi email saat pendaftaran (Issue #28)

- [ ] Migrasi database: status verifikasi + token verifikasi untuk `daftar_akun`
- [ ] Endpoint verifikasi: buat token saat register, endpoint konfirmasi token, endpoint kirim ulang (dengan rate limit)
- [ ] Pengiriman email verifikasi dari backend (tautan konfirmasi)
- [ ] Frontend: halaman/pesan "cek email Anda", halaman hasil verifikasi, tombol kirim ulang

### US-12 — Peta terpadu semua hub

- [ ] Backend: endpoint `GET /api/locations/map` yang mengembalikan semua hub beserta koordinat
- [ ] Tambahkan koordinat (lat/lng) pada data hub cadangan di frontend
- [ ] Frontend: komponen peta gabungan dengan marker semua hub dan popup detail
- [ ] Uji: semua hub tampil dalam satu peta dan popup berisi nama + alamat hub

### US-13 — Sinkronisasi dokumentasi

- [ ] Perbarui `API_CONTRACT.md` root agar sesuai implementasi backend saat ini (atau arahkan ke versi backend)
- [ ] Perbarui deskripsi repo menjadi deskripsi SRK (Rent-Go)
- [ ] Cek README: tautan dan status fitur sesuai keadaan terakhir

### US-14 — Deployment & monitoring

- [ ] Konfigurasi deploy frontend ke Vercel dan sesuaikan workflow CD
- [ ] Konfigurasi deploy backend ke Render (env: DATABASE_URL, SESSION_SECRET, kredensial Storage)
- [ ] Integrasikan Sentry di frontend dan backend
- [ ] Dokumentasikan langkah deploy dan variabel lingkungan di README/docs

## Catatan

- Story yang sudah selesai (US-01 s.d. US-09) tidak dibuatkan issue baru; riwayatnya ada di PR dan commit repo.
- Pemecahan US-10 dan US-11 juga dibuat sebagai **sub-issue** di GitHub agar kemajuannya terlacak per tugas.
- Backlog ini hidup berdampingan dengan `docs/MILESTONES.md`: US-10 s.d. US-13 masuk milestone M3, US-14 masuk M4.
