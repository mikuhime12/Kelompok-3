// Kontak WhatsApp dari konfigurasi, bukan nomor dummy di kode.
// VITE_WHATSAPP_NUMBER kosong/tidak valid -> null -> tombol Bantuan/WhatsApp
// tidak ditampilkan sama sekali (perilaku aman, tidak mengarang nomor).
export function whatsappUrl(rawNumber) {
  if (typeof rawNumber !== 'string') return null;
  const digits = rawNumber.replace(/[^\d]/g, '');
  // Format internasional tanpa "+": 8-15 digit, tidak diawali 0.
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return `https://wa.me/${digits}`;
}
