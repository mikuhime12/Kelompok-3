# Pembayaran Manual Teraudit & Expiry Booking Pending (Issue #47)

Dokumen ini menjelaskan aturan yang ditegakkan kode untuk booking
`pending_confirmation` dan pembayaran manual. Payment gateway sungguhan
**belum** terintegrasi karena membutuhkan akun/merchant milik pemilik
bisnis; titik integrasinya disiapkan di bagian akhir dokumen ini dan
tidak ada kredensial yang dikarang di repo.

## Expiry booking pending

- Booking `pending_confirmation` yang **belum dibayar** menahan stok
  maksimal **120 menit (2 jam)** sejak dibuat
  (`BOOKING_PENDING_TTL_MINUTES`, rentang 5–1440). Batasnya dikembalikan
  API sebagai `pendingExpiresAt`.
- Lewat batas itu status menjadi **`expired`** dan stok terlepas.
  Mekanismenya dua lapis, tanpa layanan eksternal:
  1. *Lazy expiry* — sebelum cek stok, baca booking/transaksi, dashboard,
     dan laporan, booking kedaluwarsa disapu (`lib/bookingExpiry.js`).
     Pengecekan stok juga mengecualikan pending kedaluwarsa secara SQL,
     jadi stok tidak terkunci walau penyapuan belum berjalan.
  2. *Job interval* di `backend/server.js` menyapu saat start lalu
     tiap 5 menit.
- Booking pending yang **sudah lunas tidak kedaluwarsa** (menunggu
  konfirmasi admin dengan uang sudah masuk); `pending_expires_at`
  dikosongkan saat lunas atau dikonfirmasi.
- Booking pending lama saat migrasi `1801000000000` dijalankan di-backfill
  `created_at + 2 jam`, jadi yang sudah lama menggantung langsung
  kedaluwarsa pada penyapuan pertama.
- `expired` adalah status akhir; pelanggan membuat booking baru.

## Batas booking pending aktif

Agar satu pihak tidak menghabiskan stok hub tanpa membayar:

| Pemilik | Maks pending aktif | Env |
|---|---|---|
| Akun login | 3 | `BOOKING_MAX_PENDING_PER_ACCOUNT` |
| Per IP (hash SHA-256, IP mentah tidak disimpan) | 5 | `BOOKING_MAX_PENDING_PER_IP` |

Melewati batas → `429 TOO_MANY_PENDING_BOOKINGS`. Penghitungan
disserialkan per pemilik dengan advisory lock di dalam transaksi
pembuatan booking. Replay `Idempotency-Key` yang sah tetap
mengembalikan booking awal (tidak dihitung sebagai booking baru).

## State machine pembayaran

Status pembayaran: `unpaid` → `paid` → `refunded`, dikunci terhadap
status booking (`backend/lib/paymentStatus.js`, ditegakkan di
`PATCH /api/admin/bookings/:id/payment` dan UI admin transaksi):

| Transisi | Syarat |
|---|---|
| `unpaid → paid` | Booking bukan `cancelled`/`rejected`/`expired`. Metode wajib; referensi wajib kecuali `Tunai`; `amount` bila dikirim harus sama dengan total (lunas penuh — DP/pembayaran sebagian belum didukung dan ditolak eksplisit). |
| `paid → refunded` | Hanya dari `paid`, dan booking sudah `cancelled`/`rejected`/`expired`/`completed`. Booking aktif harus dibatalkan/ditolak dulu agar stok terlepas. Metode + referensi (kecuali tunai) wajib. |
| `paid → unpaid` | Hanya koreksi salah catat saat booking `pending_confirmation`/`confirmed`, wajib alasan (`note`). Booking batal yang sudah dibayar wajib lewat refund; booking `ongoing`/`completed` tidak bisa kembali belum dibayar. Booking pending mendapat jendela expiry baru. |
| `paid → paid` | Hanya verifikasi ulang pembayaran legacy (lihat bawah) dengan metode + referensi asli. |
| `refunded → *`, `unpaid → refunded` | Selalu ditolak. |

Kaitan dengan status booking
(`PATCH /api/admin/bookings/:id/status`):

- `confirmed` boleh belum dibayar (admin yang memutuskan menahan unit).
- **`ongoing` dan `completed` wajib `paid`** — transaksi selesai tidak
  boleh belum dibayar (`409 PAYMENT_REQUIRED`).
- Pembatalan booking yang sudah lunas (oleh pelanggan/admin) tidak
  otomatis refund: `paidRevenue` langsung berhenti menghitungnya dan
  admin mencatat refund-nya secara eksplisit.

## Audit pembayaran (tabel `payments`)

Setiap perubahan pembayaran tercatat satu baris audit yang tidak diubah
lagi: `entry_type` (`payment`/`refund`/`reversal`/`legacy_unverified`),
`provider` (`manual` untuk pencatatan admin), `amount` (bigint),
`currency`, `method`, `reference`, `paid_at` (waktu pembayaran/refund
terjadi; boleh diisi admin untuk pencatatan susulan, tidak boleh masa
depan), `from_payment_status` → `to_payment_status`, `booking_status`
saat itu, `recorded_by` + `recorded_by_label` (snapshot pelaku admin),
`note`, `created_at`. Riwayatnya tampil di detail transaksi admin
(`GET /api/admin/bookings/:id` → `payments[]`).

Keadaan terkini terdenormalisasi di `bookings`: `payment_status`,
`payment_method`, `payment_verified`, `paid_at`, `payment_reference`,
`payment_recorded_by`.

## Data lama (legacy) & paidRevenue

Migrasi `1798` dulu menandai booking lama
`confirmed`/`ongoing`/`completed` sebagai `paid` tanpa bukti apa pun.
Migrasi `1801` menanganinya apa adanya:

- Baris audit `legacy_unverified` dibuat dengan `paid_at = NULL` dan
  tanpa pelaku (waktu/pelaku pembayaran lama memang tidak diketahui).
- `payment_verified = false`; UI menampilkannya sebagai
  “Lunas (belum terverifikasi)”.
- **`paidRevenue` (dashboard), `summary.paid` (laporan), dan
  `total_paid` (pengguna) hanya menghitung pembayaran terverifikasi
  pada booking yang tidak `cancelled`/`rejected`/`expired`.**
  Pendapatan tidak dikarang dari penandaan otomatis lama; jumlah legacy
  dilaporkan terpisah (`summary.legacyUnverified`).
- Admin memverifikasi ulang dengan referensi asli lewat tindakan
  “Verifikasi ulang pembayaran lama” (`paid → paid`), setelah itu baru
  masuk pendapatan.

## Uang bigint & laporan

- `vehicles.price`, `bookings.vehicle_subtotal/driver_subtotal/discount/total`,
  dan `payments.amount` adalah `bigint`; agregat `SUM` tidak lagi
  di-cast `::int` (harga maks × 90 hari melampaui int32). API tetap
  mengembalikan angka JSON.
- `GET /api/admin/reports/transactions` berpaginasi eksplisit
  (`page`, `limit` maks 1000) dengan `meta { page, limit, returned,
  total, totalPages, truncated }`. `summary` selalu menghitung seluruh
  hasil filter. Ekspor Excel/PDF di frontend mengambil semua halaman
  dan memberi peringatan bila masih terpotong, jadi ekspor tidak lagi
  tidak lengkap diam-diam.

## Titik integrasi payment gateway (menunggu akun pemilik)

Belum ada gateway yang terhubung. Saat akun merchant tersedia
(Midtrans/Xendit/dll. — keputusan + kredensial dari pemilik, disimpan
di env/secret manager, **bukan** di repo):

1. Buat pembayaran dari booking `pending_confirmation`/`confirmed`
   dengan `order_id = booking.id`; simpan token/URL bayar untuk pelanggan.
2. Webhook gateway (verifikasi signature sesuai provider) menulis baris
   `payments` dengan `provider = '<nama gateway>'`,
   `reference = transaction_id` provider, `entry_type = 'payment'`,
   lalu memperbarui keadaan `bookings` sama seperti pencatatan manual.
   Indeks unik `(provider, reference)` membuat webhook terkirim ulang
   tidak tercatat dua kali.
3. Transisi harus tetap melewati `checkPaymentTransition` yang sama;
   pembayaran gateway yang masuk setelah booking `expired`/`cancelled`
   dicatat lalu di-refund lewat provider, bukan menghidupkan booking.
4. Refund gateway menulis `entry_type = 'refund'` dengan referensi
   refund provider.
5. Expiry pending (2 jam) menjadi batas waktu bayar yang ditampilkan
   ke pelanggan; samakan `expiry` di sisi gateway bila provider
   mendukungnya.
