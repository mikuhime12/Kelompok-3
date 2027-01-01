import { env } from 'node:process'
import react from '@vitejs/plugin-react'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// Validasi konfigurasi production saat build:
// - VITE_API_BASE_URL terisi tetapi bukan URL HTTPS valid -> build GAGAL eksplisit.
// - VITE_API_BASE_URL kosong -> peringatan keras; aplikasi production menolak
//   request dengan pesan konfigurasi (tidak diam-diam ke localhost).
//   (Tidak digagalkan di sini agar CI lint+build tanpa env tetap hijau.)
function validateApiUrl(command) {
  if (command !== 'build') return
  const raw = (env.VITE_API_BASE_URL || env.VITE_API_URL || '').trim() // alias lama
  if (!raw) {
    console.warn(
      '\n[Rent-Go] PERINGATAN: VITE_API_BASE_URL kosong. Build production ini akan ' +
        'menolak request API dengan pesan konfigurasi. Isi VITE_API_BASE_URL ' +
        '(URL HTTPS backend) di environment deploy lalu build ulang.\n',
    )
    return
  }
  let parsed
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error(`VITE_API_BASE_URL tidak valid: "${raw}"`)
  }
  const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)
  if (isLocalhost) {
    throw new Error('VITE_API_BASE_URL untuk build production tidak boleh menunjuk localhost.')
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`VITE_API_BASE_URL production wajib HTTPS, sekarang: "${raw}"`)
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => {
  validateApiUrl(command)
  return {
    base: env.VITE_BASE_PATH
      ? `${env.VITE_BASE_PATH.replace(/\/?$/, '/')}`
      : '/',
    plugins: [
      react(),
      tailwindcss(),
      // Unggah source map ke Sentry (gratis) hanya bila SENTRY_AUTH_TOKEN
      // ada di environment build (Vercel Production / GitHub Actions secret).
      // Tanpa token plugin tidak dipasang sama sekali, jadi build lokal dan
      // CI tetap lolos. Token jangan pernah ditulis/commit ke repo.
      ...(env.SENTRY_AUTH_TOKEN
        ? [
            sentryVitePlugin({
              org: 'gogio',
              project: 'rent-go-frontend',
              authToken: env.SENTRY_AUTH_TOKEN,
              sourcemaps: {
                assets: './dist/**',
                // Hapus .map setelah unggah agar tidak ikut terpublikasi.
                filesToDeleteAfterUpload: './dist/**/*.map',
              },
            }),
          ]
        : []),
    ],
    build: {
      // Source map 'hidden': file .map dibuat saat build tetapi tidak
      // dirujuk dari bundle; plugin Sentry di atas yang mengunggahnya.
      sourcemap: 'hidden',
    },
  }
})
