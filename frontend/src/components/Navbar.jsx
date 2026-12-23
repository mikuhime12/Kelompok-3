import { useEffect, useState } from 'react';
import { whatsappUrl } from '../lib/contact';
import { Headphones, Menu, X, LogOut, CarFront, History, Moon, Sun, LayoutDashboard, ClipboardList, KeyRound } from 'lucide-react';

export default function Navbar({
  onSelectCategory,
  onLogout,
  onOpenHistory,
  onOpenAuth,
  onOpenAdmin,
  onOpenLookup,
  onOpenChangePassword,
  authLoading = false,
  isAdmin = false,
  isLoggedIn = false,
  historyCount = 0,
  isDarkMode,
  onToggleDarkMode,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const bantuanUrl = whatsappUrl(import.meta.env.VITE_WHATSAPP_NUMBER);

  // Escape menutup menu mobile.
  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  return (
    <header className="sticky top-0 z-50 bg-[#f4f5ef]/90 backdrop-blur-md border-b border-emerald-100/60 transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          
          {/* Brand Logo */}
          <button
            type="button"
            className="flex items-center gap-3 text-left"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Kembali ke atas"
          >
            <div className="w-10 h-10 rounded-2xl bg-[#173c35] flex items-center justify-center text-[#d5f36a]">
              <CarFront className="w-5 h-5" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-1">
                <span className="text-xl font-extrabold text-slate-900 tracking-tight">Rent-Go</span>
              </div>
              <span className="text-[9px] font-bold tracking-widest text-slate-500 uppercase -mt-1">
                RENTAL KENDARAAN
              </span>
            </div>
          </button>

          {/* Center Navigation Links */}
          <nav className="hidden lg:flex items-center gap-7">
            <a 
              href="#armada"
              className="text-sm font-semibold text-slate-700 hover:text-emerald-700 transition"
              onClick={() => onSelectCategory && onSelectCategory('Semua')}
            >
              Armada
            </a>
            <a 
              href="#armada" 
              className="text-sm font-semibold text-slate-700 hover:text-emerald-700 transition"
              onClick={() => onSelectCategory && onSelectCategory('Sewa Motor')}
            >
              Sewa Motor
            </a>
            <a 
              href="#armada" 
              className="text-sm font-semibold text-slate-700 hover:text-emerald-700 transition"
              onClick={() => onSelectCategory && onSelectCategory('Mobil')}
            >
              Sewa Mobil
            </a>
            <a 
              href="#lokasi-hub" 
              className="text-sm font-semibold text-slate-700 hover:text-emerald-700 transition"
            >
              Lokasi Hub
            </a>
          </nav>

          {/* Right Action Buttons */}
          <div className="hidden lg:flex items-center gap-4">
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="w-9 h-9 rounded-full border border-slate-200 bg-white text-slate-600 hover:text-emerald-700 hover:border-emerald-300 transition flex items-center justify-center"
              aria-label={isDarkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={isDarkMode ? 'Mode terang' : 'Mode gelap'}
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenLookup}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-emerald-700 transition"
            >
              <ClipboardList className="w-3.5 h-3.5 text-emerald-600" />
              <span>Cek Pesanan</span>
            </button>
            {isAdmin && <button
              type="button"
              onClick={onOpenAdmin}
              className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-900 transition"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Admin</span>
            </button>}
            {authLoading ? (
              <span className="text-xs font-semibold text-slate-500" aria-live="polite">Memeriksa sesi…</span>
            ) : isLoggedIn ? <button
              type="button"
              onClick={onOpenHistory}
              className="relative flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-emerald-700 transition"
            >
              <History className="w-3.5 h-3.5 text-emerald-600" />
              <span>Historis</span>
              {historyCount > 0 && (
                <span className="min-w-4 h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-black flex items-center justify-center">
                  {historyCount > 99 ? '99+' : historyCount}
                </span>
              )}
            </button> : <>
              <button type="button" onClick={() => onOpenAuth('login')} className="text-xs font-bold text-slate-700 hover:text-emerald-800 transition px-2 py-1.5">
                Masuk
              </button>
            </>}
            {bantuanUrl && (
              <a
                href={bantuanUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-emerald-700 transition"
              >
                <Headphones className="w-3.5 h-3.5 text-emerald-600" />
                <span>Bantuan</span>
              </a>
            )}

            {isLoggedIn && <button type="button" onClick={onOpenChangePassword} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-emerald-800 transition px-1 py-1.5">
              <KeyRound className="w-3.5 h-3.5 text-emerald-600" /> Ganti Password
            </button>}
            {isLoggedIn && <button type="button" onClick={onLogout} className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 hover:text-emerald-800 transition px-2 py-1.5">
              <LogOut className="w-3.5 h-3.5" /> Keluar
            </button>}
          </div>

          {/* Mobile Hamburger Button */}
          <div className="flex lg:hidden items-center gap-2">
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="w-9 h-9 rounded-full border border-slate-200 bg-white text-slate-600 hover:text-emerald-700 transition flex items-center justify-center"
              aria-label={isDarkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={isDarkMode ? 'Mode terang' : 'Mode gelap'}
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div id="mobile-menu" className="lg:hidden py-4 border-t border-emerald-100/80 space-y-3 bg-white/95 backdrop-blur-lg rounded-b-2xl px-4 shadow-xl">
            <a
              href="#armada"
              onClick={() => {
                setMobileMenuOpen(false);
                onSelectCategory && onSelectCategory('Semua');
              }}
              className="block py-2 text-sm font-semibold text-slate-700 hover:text-emerald-700"
            >
              Armada
            </a>
            <a
              href="#armada"
              onClick={() => {
                setMobileMenuOpen(false);
                onSelectCategory && onSelectCategory('Sewa Motor');
              }}
              className="block py-2 text-sm font-semibold text-slate-700 hover:text-emerald-700"
            >
              Sewa Motor
            </a>
            <a
              href="#armada"
              onClick={() => {
                setMobileMenuOpen(false);
                onSelectCategory && onSelectCategory('Mobil');
              }}
              className="block py-2 text-sm font-semibold text-slate-700 hover:text-emerald-700"
            >
              Sewa Mobil
            </a>
            <a
              href="#lokasi-hub"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-semibold text-slate-700 hover:text-emerald-700"
            >
              Lokasi Hub
            </a>
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {bantuanUrl && (
                  <a
                    href={bantuanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-600"
                  >
                    <Headphones className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Bantuan</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onOpenLookup(); }}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-600"
                >
                  <ClipboardList className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Cek Pesanan</span>
                </button>
                {isAdmin && <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onOpenAdmin(); }}
                  className="flex items-center gap-1.5 text-xs font-bold text-emerald-700"
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  <span>Admin</span>
                </button>}
                {isLoggedIn && <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenHistory();
                  }}
                  className="relative flex items-center gap-1.5 text-xs font-semibold text-slate-600"
                >
                  <History className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Historis</span>
                  {historyCount > 0 && (
                    <span className="min-w-4 h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-black flex items-center justify-center">
                      {historyCount > 99 ? '99+' : historyCount}
                    </span>
                  )}
                </button>}
                {isLoggedIn && <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onOpenChangePassword?.(); }}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-600"
                >
                  <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Ganti Password</span>
                </button>}
              </div>
              {authLoading ? (
                <span className="text-xs font-semibold text-slate-500">Memeriksa sesi…</span>
              ) : isLoggedIn ? <button type="button" onClick={() => { setMobileMenuOpen(false); onLogout(); }} className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 px-3 py-1.5 rounded-lg border border-slate-200">
                <LogOut className="w-3.5 h-3.5" /> Keluar
              </button> : <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setMobileMenuOpen(false); onOpenAuth('login'); }} className="text-xs font-bold text-slate-700 px-2 py-1.5">Masuk</button>
              </div>}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
