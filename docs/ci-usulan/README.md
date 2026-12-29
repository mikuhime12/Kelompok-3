# Usulan Workflow CI/CD — Menunggu Push Manual Pemilik Repo

Muse GitHub App **tidak memiliki izin Workflows**, jadi file di folder
ini belum aktif sampai pemilik repo menyalinnya ke `.github/workflows/`.
Dependabot (`.github/dependabot.yml`) bukan workflow dan sudah aktif.
Panduan deploy lengkap (Vercel + Render): `docs/DEPLOY.md`.

## CI (sudah aktif)

`ci.yml` di folder ini sudah disalin ke `.github/workflows/ci.yml` dan
berjalan (push semua branch + PR ke `main`/`feat/**`; frontend lint +
`npm test` + build + `npm audit --audit-level=high`; backend migrasi +
seed + tes dengan coverage threshold + `npm audit --audit-level=high`).

## CD (Tugas 6 / T61 — salin manual)

`cd.yml` di folder ini adalah pipeline Continuous Deployment: setiap
push ke `main` men-deploy backend ke **Render** (Deploy Hook service Render) lalu
memicu **Deploy Hook Vercel** untuk frontend.
Versi CD yang aktif sekarang masih catatan manual dan harus diganti.

Prasyarat: service Render + project Vercel sudah dibuat dan env production
terisi (lihat `docs/DEPLOY.md` langkah 1–4), serta dua secret tersimpan
di GitHub **Settings → Secrets and variables → Actions**:
`RENDER_DEPLOY_HOOK` dan `VERCEL_DEPLOY_HOOK`. Nilai rahasia tidak boleh
ditulis di file workflow.

Dari checkout lokal branch `main` yang sudah `git pull` terbaru:

```powershell
# Windows PowerShell, dari root repo
cd "C:\Users\MyBook Hype AMD\Downloads\Kelompok-3"
Copy-Item docs\ci-usulan\cd.yml .github\workflows\cd.yml -Force
git add .github/workflows/cd.yml
git commit -m "ci(cd): deploy otomatis ke Render + Vercel saat push main (T61)"
git push origin main
```

Jangan `git add .` (berisiko ikut mem-push `.env`). Push commit ini
langsung memicu run CD pertama di tab **Actions**.

## Setelah push manual

1. Buka tab **Actions** — run **CD** harus hijau kedua job-nya
   (`Deploy backend ke Render`, `Deploy frontend ke Vercel`).
2. Bila job gagal karena secret kosong, isi secret-nya lalu
   **Re-run jobs**; pesan errornya menyebut secret yang kurang.
3. Verifikasi URL production Vercel + `<url-backend>/readyz`, lalu
   uji siklus CD dengan PR kecil ke `main` (ketentuan T61) dan
   screenshot buktinya untuk laporan.
