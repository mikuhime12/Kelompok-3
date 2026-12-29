# Usulan Workflow CI/CD — Menunggu Push Manual Pemilik Repo

Muse GitHub App **tidak memiliki izin Workflows**, jadi file di folder
ini belum aktif. Dependabot (`.github/dependabot.yml`) bukan workflow dan
sudah di-push langsung.

## Yang harus dilakukan pemilik repo (persis)

Dari checkout lokal branch `feat/perbarui-fe` yang sudah `git pull`
terbaru:

```powershell
# Windows PowerShell, dari root repo
Copy-Item docs\ci-usulan\ci.yml .github\workflows\ci.yml -Force
Copy-Item docs\ci-usulan\cd.yml .github\workflows\cd.yml -Force
git add .github/workflows/ci.yml .github/workflows/cd.yml
git commit -m "ci: jalankan CI di branch fitur, test FE, coverage, audit; hentikan deploy Pages (#48, #33)"
git push origin feat/perbarui-fe
```

```bash
# Linux/macOS, dari root repo
cp docs/ci-usulan/ci.yml .github/workflows/ci.yml
cp docs/ci-usulan/cd.yml .github/workflows/cd.yml
git add .github/workflows/ci.yml .github/workflows/cd.yml
git commit -m "ci: jalankan CI di branch fitur, test FE, coverage, audit; hentikan deploy Pages (#48, #33)"
git push origin feat/perbarui-fe
```

Jangan `git add .` (berisiko ikut mem-push `.env`).

## Isi usulan

- `ci.yml`: push semua branch + PR ke `main`/`feat/**`; frontend
  lint + `npm test` + build + `npm audit --audit-level=high`; backend
  migrasi + seed + tes dengan coverage threshold (baris 80%, cabang 65%,
  fungsi 75% — di bawah capaian terukur 87/71/85% pada 23 Des 2026) +
  `npm audit --audit-level=high`.
- `cd.yml`: push ke `main` -> build produksi frontend -> deploy
  backend Railway + frontend Vercel via Deploy Hook -> smoke test
  URL publik (`docs/DEPLOY.md` bagian 7). Butuh Actions secrets
  `RAILWAY_TOKEN`/`VERCEL_DEPLOY_HOOK_URL` dan variables
  `VITE_API_BASE_URL`/`BACKEND_PUBLIC_URL`/`FRONTEND_PUBLIC_URL`.

## Setelah push manual

1. Buka tab **Actions** — workflow CI harus jalan untuk commit tersebut
   dan kedua job hijau (`Lint and build`, `Backend unit + integration tests`).
2. Bila `npm audit` gagal karena kerentanan high baru, perbarui dependensi
   terkait (Dependabot akan membuka PR mingguan) lalu ulangi.
3. Komentari issue #48 bahwa workflow sudah aktif agar issue bisa ditutup.
