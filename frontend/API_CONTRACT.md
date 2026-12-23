# API Contract — Frontend Rent-Go

Kontrak API kanonis ada di **[`../backend/API_CONTRACT.md`](../backend/API_CONTRACT.md)**
(seluruh endpoint terimplementasi; disinkronkan 23 Desember 2026, issue
#32). File ini hanya catatan sisi klien agar tidak ada dua kontrak yang
berbeda isi.

## Konfigurasi klien

- Base URL dari `VITE_API_URL` (lihat `frontend/.env.example` dan
  `src/lib/apiConfig.js`). Lokal: `http://localhost:3000`. Production
  wajib HTTPS; kosong/bukan HTTPS/localhost membuat aplikasi menolak
  request dengan pesan konfigurasi eksplisit.
- Semua panggilan lewat `src/lib/api.js` dengan `credentials: "include"`
  (cookie sesi `httpOnly`; token tidak disimpan di localStorage).
- Error dibaca dari `error.message` (fallback `message` endpoint auth);
  validasi field dari `error.details[]`. Sesi kedaluwarsa (401) ditangani
  global (`src/lib/authEvents.js`).
- Sentry frontend opsional via `VITE_SENTRY_DSN` (no-op bila kosong,
  `src/lib/sentry.js`).

## Pemetaan UI ke API

| UI | Endpoint |
|---|---|
| Katalog armada + filter + ketersediaan | `GET /api/vehicles`, `GET /api/vehicles/:id/availability` |
| Hub + peta terpadu Leaflet/OpenStreetMap | `GET /api/locations`, `GET /api/locations/map` |
| Quote + buat booking | `POST /api/bookings/quote`, `POST /api/bookings` (`Idempotency-Key`) |
| Histori akun | `GET /api/bookings/mine` |
| Cek/batal pesanan tamu | `GET`/`POST /api/bookings/:id[/cancel]` + header `X-Booking-Token` |
| Login/register/verifikasi/reset/ganti password | `/api/login`, `/api/register`, `/api/verify-email`, `/api/resend-verification`, `/api/forgot-password`, `/api/reset-password`, `/api/change-password`, `/api/me`, `/api/logout` |
| Halaman `/admin` | `/api/admin/*` (dashboard, users, roles, vehicles, bookings, reports, uploads) + `GET /api/admin/me/permissions` untuk menu per izin |

Detail request/response, status code, rate limit, dan aturan validasi:
`../backend/API_CONTRACT.md`. Deploy: `../docs/DEPLOY.md`.
