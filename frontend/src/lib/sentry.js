// Integrasi Sentry frontend memakai SDK resmi @sentry/react.
// DSN diisi lewat env deploy Vercel (VITE_SENTRY_DSN), bukan ditulis di repo.
// Bila DSN kosong -> SDK tidak diinisialisasi (no-op total).
// Opsional: VITE_SENTRY_ENVIRONMENT, VITE_SENTRY_RELEASE.

import * as Sentry from '@sentry/react';

const env = () => ({
  dsn: import.meta.env?.VITE_SENTRY_DSN,
  environment:
    import.meta.env?.VITE_SENTRY_ENVIRONMENT ||
    (import.meta.env?.PROD ? 'production' : 'development'),
  release: import.meta.env?.VITE_SENTRY_RELEASE,
});

let installed = false;

/** Inisialisasi Sentry. Aman dipanggil walau DSN kosong. */
export function initSentry() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const { dsn, environment, release } = env();
  if (!dsn) return; // no-op: jangan inisialisasi SDK
  Sentry.init({
    dsn,
    environment,
    ...(release ? { release } : {}),
    // Hanya error monitoring; tracing/replay tidak diaktifkan agar
    // kuota paket gratis hemat dan tidak merekam sesi pengguna.
    tracesSampleRate: 0,
  });
}

export function captureException(error, context = {}) {
  if (!env().dsn) return false;
  Sentry.captureException(error, {
    tags: { path: window.location.pathname, ...context.tags },
    extra: context.extra ?? {},
  });
  return true;
}
