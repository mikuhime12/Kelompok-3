import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRupiah, rentalDays, validateRange } from './datetime.js';
import { ADMIN_TRANSITIONS, CANCELLABLE, statusMeta } from './bookingStatus.js';

// Tanggal dibuat relatif terhadap hari pengujian agar tidak kedaluwarsa.
// Format mengikuti input form: jam dinding WIB "YYYY-MM-DDTHH:mm".
const wibInput = (daysAhead, hour = '09:00') => {
  const date = new Date(Date.now() + daysAhead * 86_400_000 + 7 * 3_600_000)
    .toISOString()
    .slice(0, 10);
  return `${date}T${hour}`;
};

test('C-01 rentalDays: durasi tepat dua hari', () => {
  assert.equal(rentalDays('2026-10-15T09:00', '2026-10-17T09:00'), 2);
});

test('C-02 rentalDays: kelebihan jam dibulatkan ke atas dan durasi minimum satu hari', () => {
  assert.equal(rentalDays('2026-10-15T09:00', '2026-10-17T10:00'), 3);
  assert.equal(rentalDays('2026-10-15T09:00', '2026-10-15T12:00'), 1);
});

test('C-03 validateRange: rentang masa depan yang valid diterima', () => {
  assert.equal(validateRange(wibInput(7), wibInput(9)), '');
});

test('C-04 validateRange: waktu kembali sebelum waktu ambil ditolak', () => {
  assert.equal(
    validateRange(wibInput(9), wibInput(7)),
    'Waktu kembali harus setelah waktu ambil.',
  );
});

test('C-05 validateRange: tanggal kosong atau format salah ditolak', () => {
  assert.equal(validateRange('', wibInput(9)), 'Pilih tanggal & jam ambil.');
  assert.equal(validateRange(wibInput(7), '17/10/2026'), 'Pilih tanggal & jam kembali.');
});

test('C-06 validateRange: durasi lebih dari 90 hari ditolak', () => {
  assert.equal(
    validateRange(wibInput(7), wibInput(120)),
    'Durasi sewa maksimal 90 hari.',
  );
});

test('C-07 formatRupiah: memformat nominal dan nilai kosong', () => {
  assert.equal(formatRupiah(1_700_000), 'Rp 1.700.000');
  assert.equal(formatRupiah(null), 'Rp 0');
});

test('C-08 status booking: label, status yang dapat dibatalkan, dan transisi admin', () => {
  assert.equal(statusMeta('confirmed').label, 'Dikonfirmasi');
  assert.equal(statusMeta('status-baru').label, 'status-baru');
  assert.deepEqual(CANCELLABLE, ['pending_confirmation', 'confirmed']);
  assert.ok(ADMIN_TRANSITIONS.pending_confirmation.includes('confirmed'));
  assert.ok(!ADMIN_TRANSITIONS.pending_confirmation.includes('completed'));
  assert.deepEqual(ADMIN_TRANSITIONS.completed, []);
});

test('C-09 validateRange: batas tepat 90 hari diterima, 91 hari ditolak (boundary)', () => {
  assert.equal(validateRange(wibInput(7), wibInput(97)), '');
  assert.equal(
    validateRange(wibInput(7), wibInput(98)),
    'Durasi sewa maksimal 90 hari.',
  );
});

test('C-10 validateRange: waktu ambil di masa lalu ditolak (negative)', () => {
  assert.equal(
    validateRange(wibInput(-1), wibInput(2)),
    'Waktu ambil tidak boleh di masa lalu.',
  );
});

test('C-11 rentalDays: waktu ambil sama dengan kembali tetap satu hari (boundary)', () => {
  assert.equal(rentalDays('2026-10-15T09:00', '2026-10-15T09:00'), 1);
  assert.equal(formatRupiah(0), 'Rp 0');
});

test('C-12 validateRange: kembali tepat sama dengan ambil ditolak (boundary)', () => {
  assert.equal(
    validateRange(wibInput(7), wibInput(7)),
    'Waktu kembali harus setelah waktu ambil.',
  );
});
