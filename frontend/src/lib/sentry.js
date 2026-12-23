// Integrasi Sentry sisi kode (frontend) tanpa dependensi SDK tambahan:
// mengirim event error ke endpoint envelope Sentry memakai DSN dari env
// VITE_SENTRY_DSN. Bila DSN kosong/tidak valid -> no-op total (tidak ada
// request keluar). DSN Sentry memang publik untuk frontend, tetapi tetap
// diisi lewat env deploy (Vercel), bukan ditulis di repo.
// Opsional: VITE_SENTRY_ENVIRONMENT, VITE_SENTRY_RELEASE.

export function parseSentryDsn(dsn) {
  if (typeof dsn !== 'string' || !dsn.trim()) return null;
  try {
    const url = new URL(dsn.trim());
    const projectId = url.pathname.replace(/\//g, '');
    if (!url.username || !/^\d+$/.test(projectId)) return null;
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') return null;
    return {
      envelopeUrl: `${url.protocol}//${url.host}/api/${projectId}/envelope/`,
      publicKey: url.username,
    };
  } catch {
    return null;
  }
}

const env = () => ({
  dsn: import.meta.env?.VITE_SENTRY_DSN,
  environment:
    import.meta.env?.VITE_SENTRY_ENVIRONMENT ||
    (import.meta.env?.PROD ? 'production' : 'development'),
  release: import.meta.env?.VITE_SENTRY_RELEASE,
});

export function captureException(error, context = {}) {
  const { dsn, environment, release } = env();
  const parsed = parseSentryDsn(dsn);
  if (!parsed) return false; // no-op bila DSN kosong/tidak valid

  const eventId = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const event = {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: 'javascript',
    level: 'error',
    environment,
    ...(release ? { release } : {}),
    exception: {
      values: [
        {
          type: error?.name || 'Error',
          value: String(error?.message || error || 'Unknown error').slice(0, 1000),
          stacktrace: error?.stack
            ? { frames: [{ filename: window.location.pathname, function: String(error.stack).slice(0, 4000) }] }
            : undefined,
        },
      ],
    },
    tags: { path: window.location.pathname, ...context.tags },
    extra: context.extra ?? {},
  };
  const envelope = [
    JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n');

  // sendBeacon agar event tetap terkirim walau halaman ditutup; fallback fetch.
  const blob = new Blob([envelope], { type: 'application/x-sentry-envelope' });
  if (navigator.sendBeacon?.(`${parsed.envelopeUrl}?sentry_key=${parsed.publicKey}&sentry_version=7`, blob)) {
    return true;
  }
  fetch(parsed.envelopeUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=rent-go-frontend/1.0, sentry_key=${parsed.publicKey}`,
    },
    body: envelope,
    keepalive: true,
  }).catch(() => {});
  return true;
}

let installed = false;

/** Pasang penangkap error global. Aman dipanggil walau DSN kosong. */
export function initSentry() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  if (!parseSentryDsn(env().dsn)) return; // no-op: jangan pasang handler
  window.addEventListener('error', (event) => {
    captureException(event.error || new Error(event.message), {
      tags: { source: 'window.onerror' },
    });
  });
  window.addEventListener('unhandledrejection', (event) => {
    captureException(
      event.reason instanceof Error ? event.reason : new Error(String(event.reason)),
      { tags: { source: 'unhandledrejection' } }
    );
  });
}
