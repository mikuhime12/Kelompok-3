import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveApiBaseUrl } from '../src/lib/apiConfig.js';
import { isSessionExpiredResponse, notifySessionExpired, onSessionExpired } from '../src/lib/authEvents.js';
import { paymentTransitions, statusMeta } from '../src/lib/bookingStatus.js';
import { whatsappUrl } from '../src/lib/contact.js';
import { rentalDays, validateRange } from '../src/lib/datetime.js';
import { isAdminRoute, isKnownRoute, stripBase, withBase } from '../src/lib/routing.js';
import { httpsUrlProblem, validateAuthForm } from '../src/lib/validation.js';

// --- Routing /admin + base path + 404 ---
test('routing: /admin dikenali, rute asing 404', () => {
  assert.equal(isAdminRoute('/admin'), true);
  assert.equal(isAdminRoute('/admin/pengguna'), true);
  assert.equal(isAdminRoute('/'), false);
  assert.equal(isKnownRoute('/'), true);
  assert.equal(isKnownRoute('/tidak-ada'), false);
});

test('routing: base path sub-path (GitHub Pages) bolak-balik', () => {
  assert.equal(stripBase('/Kelompok-3/admin', '/Kelompok-3/'), '/admin');
  assert.equal(stripBase('/Kelompok-3', '/Kelompok-3/'), '/');
  assert.equal(stripBase('/admin', '/'), '/admin');
  assert.equal(withBase('/admin', '/Kelompok-3/'), '/Kelompok-3/admin');
  assert.equal(withBase('/', '/Kelompok-3/'), '/Kelompok-3/');
  assert.equal(withBase('/admin', '/'), '/admin');
});

// --- VITE_API_BASE_URL production ---
test('apiConfig: production kosong/localhost/http ditolak eksplisit', () => {
  assert.match(resolveApiBaseUrl({ viteApiUrl: '', isProd: true }).configError, /VITE_API_BASE_URL/);
  assert.match(resolveApiBaseUrl({ viteApiUrl: 'http://localhost:3000', isProd: true }).configError, /localhost/);
  assert.match(resolveApiBaseUrl({ viteApiUrl: 'http://api.example.com', isProd: true }).configError, /HTTPS/);
  assert.equal(resolveApiBaseUrl({ viteApiUrl: 'https://api.example.com/', isProd: true }).baseUrl, 'https://api.example.com');
  assert.equal(resolveApiBaseUrl({ viteApiUrl: '', isProd: false }).baseUrl, 'http://localhost:3000');
});

// --- WhatsApp dari env ---
test('contact: nomor kosong/invalid tidak menghasilkan tautan dummy', () => {
  assert.equal(whatsappUrl(''), null);
  assert.equal(whatsappUrl(undefined), null);
  assert.equal(whatsappUrl('081234567890'), null); // format lokal ditolak
  assert.equal(whatsappUrl('+62 812-3456-7890'), 'https://wa.me/6281234567890');
});

// --- Sesi 401 global ---
test('sesi: 401 non-auth = kedaluwarsa, endpoint auth bukan', () => {
  assert.equal(isSessionExpiredResponse('/api/bookings/mine', 401), true);
  assert.equal(isSessionExpiredResponse('/api/me', 401), false);
  assert.equal(isSessionExpiredResponse('/api/login', 401), false);
  assert.equal(isSessionExpiredResponse('/api/vehicles', 200), false);
  let calls = 0;
  const off = onSessionExpired(() => { calls += 1; });
  notifySessionExpired('/api/bookings/mine');
  off();
  notifySessionExpired('/api/bookings/mine');
  assert.equal(calls, 1);
});

// --- Validasi tanggal booking ---
test('datetime: rentang booking valid/invalid', () => {
  const day = (offset) => {
    const d = new Date(Date.now() + offset * 86_400_000);
    return `${d.toISOString().slice(0, 10)}T09:00`;
  };
  assert.equal(validateRange(day(2), day(4)), '');
  assert.equal(rentalDays(day(2), day(4)), 2);
  assert.match(validateRange(day(4), day(2)), /setelah/);
  assert.match(validateRange('', day(2)), /ambil/);
  assert.match(validateRange(day(2), day(200)), /maksimal 90/);
});

// --- Status & pembayaran booking (izin transisi admin) ---
test('bookingStatus: label dan transisi pembayaran', () => {
  assert.equal(statusMeta('expired').label, 'Kedaluwarsa');
  assert.deepEqual(
    paymentTransitions({ status: 'confirmed', payment_status: 'unpaid', payment_verified: false }),
    ['paid'],
  );
  assert.deepEqual(
    paymentTransitions({ status: 'cancelled', payment_status: 'unpaid', payment_verified: false }),
    [],
  );
  assert.deepEqual(
    paymentTransitions({ status: 'completed', payment_status: 'paid', payment_verified: true }),
    ['refunded'],
  );
});

// --- Validasi auth selaras backend ---
test('validation: register trim/min/max selaras backend', () => {
  assert.deepEqual(
    validateAuthForm('register', { name: '  Budi  ', email: ' Budi@Example.com ', password: 'rahasia123' }),
    {},
  );
  assert.match(validateAuthForm('register', { name: ' ', email: 'x', password: 'pendek' }).name, /wajib/);
  assert.match(validateAuthForm('register', { name: 'Budi', email: 'bukan-email', password: 'rahasia123' }).email, /Format/);
  assert.match(validateAuthForm('register', { name: 'Budi', email: 'b@e.com', password: 'pendek' }).password, /minimal 8/);
  assert.deepEqual(validateAuthForm('login', { email: 'admin', password: 'admin' }), {});
  assert.match(
    validateAuthForm('reset', { password: 'rahasia123', confirmPassword: 'beda12345' }).confirmPassword,
    /tidak sama/,
  );
});

test('validation: URL foto wajib HTTPS', () => {
  assert.equal(httpsUrlProblem(''), '');
  assert.equal(httpsUrlProblem('https://cdn.example.com/foto.jpg'), '');
  assert.match(httpsUrlProblem('http://cdn.example.com/foto.jpg'), /https/);
  assert.match(httpsUrlProblem('bukan url'), /tidak valid/);
});
