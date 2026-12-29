# Catatan Deploy Vercel + Railway — Tugas 6

Perubahan dari versi Render:
- `render.yaml` DIHAPUS, diganti `backend/railway.json`
  (build npm ci --omit=dev, start migrate-up && npm start,
  healthcheck /readyz).
- CD deploy-backend sekarang memakai Railway CLI resmi
  (container ghcr.io/railwayapp/cli) dengan secret RAILWAY_TOKEN
  (project token) + variable RAILWAY_SERVICE_ID, bukan deploy hook.
- Frontend tetap Vercel (Root Directory frontend,
  VITE_API_BASE_URL = URL Railway).
- docs/DEPLOY.md + .env.example diperbarui ke Railway.

Langkah manual:
1. Railway: New Project > Deploy from GitHub repo > Root Directory
   backend > Generate Domain > isi Variables (lihat docs/DEPLOY.md
   bagian 2) > matikan GitHub auto-deploy service.
2. Vercel: import repo, Root Directory frontend,
   VITE_API_BASE_URL = URL Railway, Deploy.
3. Railway Variables: FRONTEND_ORIGIN + APP_BASE_URL = URL Vercel
   persis, redeploy.
4. GitHub Actions: secrets RAILWAY_TOKEN + VERCEL_DEPLOY_HOOK_URL;
   variables RAILWAY_SERVICE_ID, VITE_API_BASE_URL,
   BACKEND_PUBLIC_URL, FRONTEND_PUBLIC_URL.
5. PR kecil ke main, merge, screenshot CD hijau + aplikasi online.

Peringatan biaya: Railway tidak punya free-tier permanen; akun baru
dapat trial credit, setelahnya plan berbayar termurah. Pantau usage.
Jangan commit .env berisi secret.
