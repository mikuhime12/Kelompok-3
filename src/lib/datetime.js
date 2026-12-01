// Semua waktu pada form adalah jam dinding WIB (UTC+7), format "YYYY-MM-DDTHH:mm".
// Backend memperlakukan nilai tanpa offset sebagai WIB.
const WIB_MS = 7 * 3600 * 1000;
export const MAX_RENTAL_DAYS = 90;

export const toWibInput = (date) => new Date(date.getTime() + WIB_MS).toISOString().slice(0, 16);
export const nowWibInput = () => toWibInput(new Date());
const parseWib = (value) => new Date(`${value}:00+07:00`);

export function defaultRange() {
  const day = (offset) => {
    const d = new Date(Date.now() + WIB_MS + offset * 86_400_000);
    return `${d.toISOString().slice(0, 10)}T09:00`;
  };
  return { pickupAt: day(1), returnAt: day(3) };
}

export function rentalDays(pickupAt, returnAt) {
  const ms = parseWib(returnAt) - parseWib(pickupAt);
  return Math.max(1, Math.ceil(ms / 86_400_000));
}

/** Mengembalikan pesan error (string) atau '' bila valid. */
export function validateRange(pickupAt, returnAt) {
  const re = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  if (!re.test(pickupAt || '')) return 'Pilih tanggal & jam ambil.';
  if (!re.test(returnAt || '')) return 'Pilih tanggal & jam kembali.';
  const pick = parseWib(pickupAt);
  const ret = parseWib(returnAt);
  if (Number.isNaN(pick.getTime()) || Number.isNaN(ret.getTime())) return 'Tanggal tidak valid.';
  if (pick.getTime() < Date.now() - 5 * 60_000) return 'Waktu ambil tidak boleh di masa lalu.';
  if (ret <= pick) return 'Waktu kembali harus setelah waktu ambil.';
  if (rentalDays(pickupAt, returnAt) > MAX_RENTAL_DAYS) return `Durasi sewa maksimal ${MAX_RENTAL_DAYS} hari.`;
  return '';
}

export function formatDateTime(iso) {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(iso)) + ' WIB';
}

export const formatRupiah = (value) => 'Rp ' + Number(value ?? 0).toLocaleString('id-ID');
