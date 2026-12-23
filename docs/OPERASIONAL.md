# Operasional Backend Rent-Go (issue #48)

## Logging

- Satu baris JSON per kejadian (`backend/lib/logger.js`): `ts`, `level`,
  `event`, `requestId`, `method`, `path` (tanpa query string), `status`,
  `durationMs`, `userId` bila login. Error menyertakan `stack`.
- Setiap respons membawa header `X-Request-Id`; nilai yang sah dari
  proxy/klien dihormati. Error API menyertakan `error.requestId` agar
  laporan pengguna bisa dicocokkan ke log.
- Secret tidak dicatat: kunci sensitif (password/token/secret/cookie/
  authorization/API key/DATABASE_URL) diganti `[REDACTED]`, kredensial di
  dalam URL string disaring, query string tidak pernah dicatat.
- Level: env `LOG_LEVEL=debug|info|warn|error` (default `info`, test
  default `error`).

## Sentry

- Backend: `SENTRY_DSN` (+ `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`).
  Frontend: `VITE_SENTRY_DSN` (+ `VITE_SENTRY_ENVIRONMENT`,
  `VITE_SENTRY_RELEASE`). Kosong/tidak valid = **no-op total**.
- Implementasi envelope tanpa SDK tambahan (`backend/lib/sentry.js`,
  `frontend/src/lib/sentry.js`): error 500 backend, uncaught
  exception/rejection, error render (Error Boundary), dan error global
  browser. Konteks disaring dari secret sebelum dikirim.

## Audit log admin

- Tabel `admin_audit_log` (migrasi 1803): pelaku, aksi, entitas,
  metadata tersaring, request-id, hash IP. Dicatat untuk ubah
  role/status pengguna, matriks izin, status + pembayaran booking,
  CRUD kendaraan, dan unggah foto — atomik dalam transaksi yang sama
  bila operasinya transaksional.
- Pembayaran manual tetap teraudit rinci di tabel `payments` (#47).

## Health check & shutdown

- `GET /healthz` liveness (proses hidup, tanpa DB).
- `GET /readyz` readiness (DB menjawab `SELECT 1` < 2 detik; selain itu
  503). Dipakai `healthCheckPath` Render.
- `GET /` kompatibilitas lama, mengikuti readiness.
- SIGTERM/SIGINT: berhenti menerima koneksi, selesaikan request berjalan,
  hentikan job expiry, tutup pool, keluar 0; paksa keluar 1 setelah
  10 detik (`backend/lib/gracefulShutdown.js`).

## Rate limit (in-memory) — batasan yang disadari

| Endpoint | Batas |
|---|---|
| Login | 10 / 15 menit / IP |
| Register | 5 / jam / IP |
| Email verifikasi/reset (minta) | 5 / jam / IP+email |
| Token verifikasi/reset (pakai) | 20 / 15 menit / IP |
| Quote harga | 120 / 10 menit / IP |
| Katalog publik (kendaraan/lokasi/peta) | 600 / 10 menit / IP |
| Buat booking | 30 / 10 menit / IP |
| Cek/batal pesanan via kode akses | 60 / 10 menit / IP |
| Admin (semua) | 600 / 10 menit / akun (fallback IP) |
| Unggah foto | 30 / jam / akun (fallback IP) |

Batasan: counter di memori proses — hilang saat restart dan hanya
konsisten untuk **satu instance** (Render free saat ini). Bila backend
diskalakan >1 instance, batas efektif berlipat; pindahkan counter ke
Redis/Upstash atau tabel Postgres atomik berkedaluwarsa. Di belakang
proxy, `TRUST_PROXY` harus benar agar IP klien asli yang terhitung.

## Validasi tidak diam-diam

- Filter admin tak valid (status/paymentStatus/tanggal/page/limit/q
  terlalu panjang/includeInactive) = **400 `INVALID_FILTER`** dengan
  rincian field; tidak lagi mengembalikan semua data.
- `paymentMethod` > 50 karakter, referensi/catatan/alasan terlalu
  panjang = 422. Kunci izin tak dikenal di `PUT /api/admin/roles` = 422.
- URL foto kendaraan wajib HTTPS (http hanya localhost).
- `pickupAt` maksimal 365 hari ke depan; durasi sewa maksimal 90 hari.
- Pencarian admin `ILIKE` di-escape (`%`/`_`/`\` harfiah).

## Keamanan respons

- CORS origin tak diizinkan = **403 `CORS_ORIGIN_NOT_ALLOWED`** (bukan 500);
  request non-GET dari origin tak terdaftar juga 403.
- Security headers setara helmet untuk API JSON: `nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `Cross-Origin-Resource-Policy: same-site`, `Permissions-Policy` ketat,
  `X-Powered-By` dimatikan.
- Semua respons `/api` memakai `Cache-Control: no-store` (dinamis dan
  sebagian terautentikasi).

## Upload foto

- Tipe dicek dari magic bytes; maks 2 MB; JPG/PNG/WebP.
- Metadata EXIF/XMP/teks dibuang sebelum unggah (GPS kamera tidak
  terpublikasi).
- Fetch Supabase memakai timeout `SUPABASE_TIMEOUT_MS` (default 10 dtk).
- Nilai placeholder `.env.example` dianggap belum terkonfigurasi (503
  jelas, bukan gagal misterius).
- Foto lama di bucket kita yang diganti/dihapus dari kendaraan
  dibersihkan (orphan). Bucket `vehicle-photos` bersifat publik karena
  foto kendaraan memang publik; jangan unggah dokumen pribadi ke sana.

## Kesiapan Render

- `node-pg-migrate` di `dependencies`; migrasi lewat
  `backend/scripts/migrate.js` membaca `DATABASE_URL` env hosting
  (tanpa `--envPath .env`); `engines.node >= 20`; `main: server.js`.
- `render.yaml`: build `npm ci --omit=dev`, start migrasi + server,
  health check `/readyz`. Panduan: `docs/DEPLOY.md`.
- Seed production tidak menimpa edit admin (`SEED_OVERWRITE=true` hanya
  bila operator sadar ingin menimpa).
- `test:api` memakai httpyac terpaku versi (`httpyac@6.16.7`).

## CI

Usulan workflow di `docs/ci-usulan/` (menunggu push manual pemilik repo;
Muse GitHub App tidak punya izin Workflows): CI di semua branch, test
frontend, coverage threshold backend, `npm audit --audit-level=high`.
Dependabot mingguan sudah aktif di `.github/dependabot.yml`.
