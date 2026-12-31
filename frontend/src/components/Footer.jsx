import { ShieldCheck, MessageCircle } from 'lucide-react';
import { whatsappUrl } from '../lib/contact';

export default function Footer({ onSelectCategory }) {
  const bantuanUrl = whatsappUrl(import.meta.env.VITE_WHATSAPP_NUMBER);
  return (
    <footer className="bg-white border-t border-emerald-100/70 pt-16 pb-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Main Footer Links */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 mb-14">

          {/* Col 1: Brand Info (span 2 on lg) */}
          <div className="lg:col-span-2">
            <div className="flex items-center gap-3 mb-4">
              <img src="/foxrent-logo.svg" alt="Logo Rent-Go" className="w-11 h-11 object-contain" />
              <span className="flex flex-col">
                <span className="text-lg font-extrabold text-emerald-600 tracking-tight leading-tight">Rent-Go</span>
                <span className="text-[8px] font-bold tracking-widest text-slate-500 uppercase">Rental Kendaraan</span>
              </span>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed max-w-sm mb-6">
              Rental mobil dan motor untuk kebutuhan perjalanan harian hingga bulanan.
            </p>

            {/* Kontak: hanya tampil bila nomor WhatsApp dikonfigurasi
                (VITE_WHATSAPP_NUMBER); tidak ada tautan dummy/placeholder. */}
            {bantuanUrl && (
              <div className="flex items-center gap-2.5">
                <a
                  href={bantuanUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="WhatsApp Rent-Go"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-emerald-100 hover:text-emerald-600 text-slate-600 flex items-center justify-center transition"
                >
                  <MessageCircle className="w-4 h-4" />
                </a>
              </div>
            )}
          </div>

          {/* Col 2: Layanan Kami */}
          <div>
            <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider mb-4">
              LAYANAN KAMI
            </h4>
            <ul className="space-y-2.5 text-xs text-slate-500">
              <li>
                <a href="#armada" className="hover:text-emerald-600 transition">
                  Sewa Lepas Kunci
                </a>
              </li>
              <li>
                <a href="#armada" className="hover:text-emerald-600 transition">
                  Sewa Dengan Supir
                </a>
              </li>
              <li>
                <a href="#lokasi-hub" className="hover:text-emerald-600 transition">
                  Pilihan Mobil
                </a>
              </li>
              <li>
                <a
                  href="#armada"
                  onClick={() => onSelectCategory && onSelectCategory('Sewa Motor')}
                  className="hover:text-emerald-600 transition"
                >
                  Rental Motor Harian
                </a>
              </li>
              <li>
                <a href="#armada" className="hover:text-emerald-600 transition">
                  Durasi Sewa Fleksibel
                </a>
              </li>
            </ul>
          </div>

          {/* Col 3: Destinasi Hub */}
          <div>
            <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider mb-4">
              KOTA RENTAL
            </h4>
            <ul className="space-y-2.5 text-xs text-slate-500">
              <li>
                <a href="#lokasi-hub" className="hover:text-emerald-600 transition">
                  Jakarta
                </a>
              </li>
              <li>
                <a href="#lokasi-hub" className="hover:text-emerald-600 transition">
                  Bali
                </a>
              </li>
              <li>
                <a href="#lokasi-hub" className="hover:text-emerald-600 transition">
                  Surabaya
                </a>
              </li>
              <li>
                <a href="#lokasi-hub" className="hover:text-emerald-600 transition">
                  Yogyakarta
                </a>
              </li>
              <li>
                <a href="#lokasi-hub" className="hover:text-emerald-600 transition">
                  Bandung
                </a>
              </li>
            </ul>
          </div>

          {/* Col 4: Dukungan (tanpa tautan placeholder) */}
          <div>
            <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider mb-4">
              DUKUNGAN
            </h4>
            <ul className="space-y-2.5 text-xs text-slate-500">
              <li>
                <a href="#armada" className="hover:text-emerald-600 transition">
                  Lihat Armada
                </a>
              </li>
              <li>
                <a href="#lokasi-hub" className="hover:text-emerald-600 transition">
                  Lokasi Hub
                </a>
              </li>
              {bantuanUrl && (
                <li>
                  <a href={bantuanUrl} target="_blank" rel="noreferrer" className="hover:text-emerald-600 transition">
                    Pusat Bantuan WhatsApp
                  </a>
                </li>
              )}
            </ul>
          </div>

        </div>

        {/* Bottom Sub-bar */}
        <div className="pt-8 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-slate-500">
          <div>
            © 2026 Rent-Go. Seluruh hak cipta dilindungi.
          </div>

          <div className="flex items-center gap-2 text-slate-500 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Pembayaran Aman ISO 27001 | BCA • Mandiri • BRI • QRIS • Visa/Mastercard</span>
          </div>
        </div>

      </div>
    </footer>
  );
}
