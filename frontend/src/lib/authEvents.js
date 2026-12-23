// Pemberitahuan global sesi kedaluwarsa (401 dari API selain endpoint auth).
// App berlangganan untuk membersihkan user + memberi tahu pengguna sekali.
const listeners = new Set();

export function onSessionExpired(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifySessionExpired(path) {
  for (const listener of [...listeners]) listener(path);
}

const AUTH_PATHS = [
  '/api/me', '/api/login', '/api/register', '/api/logout',
  '/api/verify-email', '/api/resend-verification',
  '/api/forgot-password', '/api/reset-password',
];

/** 401 pada endpoint non-auth berarti sesi yang tadinya aktif sudah berakhir. */
export function isSessionExpiredResponse(path, status) {
  if (status !== 401) return false;
  const clean = String(path).split('?')[0];
  return !AUTH_PATHS.includes(clean);
}
