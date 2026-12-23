// Routing manual yang sadar base path (Vite BASE_URL, mis. "/" di Vercel
// atau "/Kelompok-3/" di GitHub Pages project site).

export function normalizeBase(base) {
  if (!base || base === '/') return '/';
  return `/${base.replace(/^\/+|\/+$/g, '')}/`;
}

/** "/Kelompok-3/admin" + base "/Kelompok-3/" -> "/admin". */
export function stripBase(pathname, base) {
  const normalized = normalizeBase(base);
  if (normalized === '/') return pathname || '/';
  if (pathname === normalized.slice(0, -1)) return '/';
  if (pathname?.startsWith(normalized)) return `/${pathname.slice(normalized.length)}`;
  return pathname || '/';
}

/** "/admin" + base "/Kelompok-3/" -> "/Kelompok-3/admin". */
export function withBase(path, base) {
  const normalized = normalizeBase(base);
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (normalized === '/') return clean;
  return clean === '/' ? normalized : `${normalized.slice(0, -1)}${clean}`;
}

export function isAdminRoute(route) {
  return route === '/admin' || route.startsWith('/admin/');
}

/** Rute yang dikenal aplikasi; selain ini tampil halaman 404 aplikasi. */
export function isKnownRoute(route) {
  return route === '/' || isAdminRoute(route);
}
