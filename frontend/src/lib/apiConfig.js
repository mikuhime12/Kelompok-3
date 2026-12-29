// Resolusi URL API tanpa diam-diam jatuh ke localhost di production.
// - Development tanpa VITE_API_BASE_URL: http://localhost:3000 (backend lokal).
// - Production tanpa VITE_API_BASE_URL / bukan HTTPS: error konfigurasi eksplisit
//   yang dilempar setiap request (UI menampilkan pesan, bukan halaman kosong
//   dan bukan diam-diam menembak localhost pengunjung).
export function resolveApiBaseUrl({ viteApiUrl, isProd } = {}) {
  const raw = typeof viteApiUrl === 'string' ? viteApiUrl.trim().replace(/\/+$/, '') : '';
  if (!raw) {
    if (isProd) {
      return {
        baseUrl: '',
        configError:
          'Konfigurasi VITE_API_BASE_URL belum diisi untuk production. ' +
          'Isi variabel lingkungan VITE_API_BASE_URL dengan URL HTTPS backend lalu deploy ulang.',
      };
    }
    return { baseUrl: 'http://localhost:3000', configError: '' };
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { baseUrl: '', configError: `VITE_API_BASE_URL tidak valid: "${raw}".` };
  }
  const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  if (isProd && parsed.protocol !== 'https:' && !isLocalhost) {
    return {
      baseUrl: '',
      configError: `VITE_API_BASE_URL production wajib HTTPS, sekarang: "${raw}".`,
    };
  }
  if (isProd && isLocalhost) {
    return {
      baseUrl: '',
      configError: 'VITE_API_BASE_URL production tidak boleh menunjuk localhost.',
    };
  }
  return { baseUrl: raw, configError: '' };
}
