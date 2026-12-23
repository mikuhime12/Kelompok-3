import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, CarFront, Home, LayoutDashboard, Loader2, LogOut, Moon, ReceiptText,
  KeyRound, ShieldCheck, Sun, Users,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import DashboardSection from '../components/admin/DashboardSection';
import UsersSection from '../components/admin/UsersSection';
import RolesSection from '../components/admin/RolesSection';
import VehiclesSection from '../components/admin/VehiclesSection';
import TransactionsSection from '../components/admin/TransactionsSection';
import { cardCls, initials, primaryBtnCls, roleMeta } from '../components/admin/shared';
import { Badge } from '../components/admin/ui';

const SECTIONS = [
  {
    id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.view',
    title: 'Dashboard', description: 'Ringkasan data penting, grafik, dan aktivitas terbaru Rent-Go.',
  },
  {
    id: 'pengguna', label: 'Pengguna', icon: Users, permission: 'users.view',
    title: 'Pengguna', description: 'Daftar pengguna, detail akun, status akun, dan pengelolaan akses.',
  },
  {
    id: 'role-izin', label: 'Role & Izin', icon: ShieldCheck, permission: 'roles.manage',
    title: 'Role & Izin', description: 'Atur siapa yang boleh melihat atau mengubah tiap bagian halaman admin.',
  },
  {
    id: 'mobil', label: 'Produk Mobil', icon: CarFront, permission: 'vehicles.view',
    title: 'Produk Mobil', description: 'Data utama aplikasi: tambah, ubah, dan hapus (nonaktifkan) produk mobil.',
  },
  {
    id: 'transaksi', label: 'Transaksi', icon: ReceiptText, permission: 'transactions.view',
    title: 'Transaksi', description: 'Status transaksi & pembayaran, detail laporan, ekspor Excel dan cetak PDF.',
  },
];

const sectionFromHash = () => {
  const id = window.location.hash.replace('#', '');
  return SECTIONS.some((s) => s.id === id) ? id : 'dashboard';
};

export default function AdminPage({
  user, authLoading, locations, onLogout, onBackHome, onOpenAuth, onOpenChangePassword, isDarkMode, onToggleDarkMode,
}) {
  const [section, setSection] = useState(sectionFromHash);
  const permissionApi = useApi(user ? '/api/admin/me/permissions' : null);
  const permissions = useMemo(
    () => permissionApi.data?.permissions ?? [],
    [permissionApi.data],
  );
  const allowedSections = SECTIONS.filter((s) => permissions.includes(s.permission));
  const activeSection = allowedSections.find((s) => s.id === section) ?? allowedSections[0];

  useEffect(() => {
    const onHashChange = () => setSection(sectionFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (id) => {
    setSection(id);
    window.history.replaceState(null, '', `#${id}`);
    window.scrollTo({ top: 0 });
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#faf9fe] flex items-center justify-center text-sm text-slate-500 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-purple-600" /> Memeriksa sesi login…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#faf9fe] flex items-center justify-center p-4">
        <div className={`${cardCls} max-w-md w-full p-8 text-center space-y-4`}>
          <span className="mx-auto w-14 h-14 rounded-2xl bg-[#173c35] text-[#d5f36a] flex items-center justify-center">
            <LayoutDashboard className="w-7 h-7" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Halaman Admin Rent-Go</h1>
            <p className="text-sm text-slate-500 mt-1">Silakan login dengan akun admin untuk melanjutkan.</p>
          </div>
          <div className="flex justify-center gap-2">
            <button type="button" onClick={() => onOpenAuth('login')} className={primaryBtnCls}>Login</button>
            <button type="button" onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 px-4 py-2.5">
              <ArrowLeft className="w-4 h-4" /> Ke Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf9fe] text-slate-800 font-sans lg:flex">
      {/* Sidebar: mode siang putih-hijau, mode malam hitam-hijau (UI kit Rent-Go) */}
      <aside className={`lg:sticky lg:top-0 lg:h-screen lg:w-72 flex-shrink-0 flex flex-col ${
        isDarkMode
          ? 'bg-[#060a08] text-white border-r border-emerald-900/50'
          : 'bg-white text-slate-800 border-r border-emerald-100 shadow-sm shadow-emerald-950/5'
      }`}>
        <div className={`px-5 py-5 flex items-center gap-3 border-b ${
          isDarkMode ? 'border-white/10' : 'border-emerald-100'
        }`}>
          <span className="w-10 h-10 rounded-2xl bg-[#173c35] text-[#d5f36a] flex items-center justify-center flex-shrink-0">
            <CarFront className="w-5 h-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-lg font-extrabold tracking-tight leading-tight">Rent-Go</span>
            <span className={`block text-[9px] font-bold tracking-widest uppercase ${
              isDarkMode ? 'text-emerald-200/60' : 'text-emerald-700/70'
            }`}>Panel Admin</span>
          </span>
          <button type="button" onClick={onToggleDarkMode}
            className={`ml-auto w-9 h-9 rounded-full border flex items-center justify-center transition ${
              isDarkMode
                ? 'border-white/15 text-slate-300 hover:text-[#d5f36a] hover:border-emerald-700'
                : 'border-emerald-200 text-slate-500 hover:text-[#173c35] hover:border-emerald-400'
            }`}
            aria-label={isDarkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}>
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <nav aria-label="Menu admin" className="px-3 py-4 flex lg:flex-col gap-1.5 overflow-x-auto">
          {allowedSections.map((item) => {
            const Icon = item.icon;
            const active = activeSection?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 whitespace-nowrap rounded-2xl px-4 py-3 text-sm font-bold transition ${
                  active
                    ? 'bg-gradient-to-r from-[#173c35] to-[#1e5a4a] text-white shadow-lg shadow-emerald-950/30 [&_svg]:text-[#d5f36a]'
                    : isDarkMode
                      ? 'text-slate-300 hover:bg-emerald-950/60 hover:text-white'
                      : 'text-slate-600 hover:bg-emerald-50 hover:text-[#173c35]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                {item.label}
              </button>
            );
          })}
          {permissionApi.loading && (
            <p className={`px-4 py-3 text-xs flex items-center gap-2 ${
              isDarkMode ? 'text-slate-400' : 'text-slate-500'
            }`}>
              <Loader2 className="w-4 h-4 animate-spin" /> Memuat izin…
            </p>
          )}

          <div className={`hidden lg:block my-2 border-t ${isDarkMode ? 'border-white/10' : 'border-emerald-100'}`} />
          <button
            type="button"
            onClick={onBackHome}
            className={`flex items-center gap-3 whitespace-nowrap rounded-2xl px-4 py-3 text-sm font-bold transition ${
              isDarkMode
                ? 'text-[#d5f36a] hover:bg-emerald-950/60'
                : 'text-[#173c35] hover:bg-emerald-50'
            }`}
          >
            <Home className="w-[18px] h-[18px]" />
            Halaman Client
          </button>
        </nav>

        <div className={`mt-auto px-5 py-5 border-t hidden lg:block ${
          isDarkMode ? 'border-white/10' : 'border-emerald-100'
        }`}>
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-[#173c35] text-[#d5f36a] text-xs font-extrabold flex items-center justify-center">
              {initials(user.nama)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold truncate">{user.nama}</span>
              <span className={`block text-[11px] truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>{user.email}</span>
            </span>
            <Badge cls={roleMeta(user.role).cls}>{roleMeta(user.role).label}</Badge>
          </div>
          <button type="button" onClick={onOpenChangePassword}
            className={`mt-4 w-full inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              isDarkMode
                ? 'border-white/15 text-slate-200 hover:bg-white/5'
                : 'border-emerald-200 text-slate-700 hover:bg-emerald-50 hover:text-[#173c35]'
            }`}>
            <KeyRound className="w-3.5 h-3.5" /> Ganti Password
            {user.mustChangePassword && (
              <span className="ml-1 rounded-full bg-amber-400 text-amber-950 px-1.5 py-0.5 text-[9px] font-black">
                WAJIB
              </span>
            )}
          </button>
          <button type="button" onClick={onLogout}
            className={`mt-2 w-full inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              isDarkMode
                ? 'border-white/15 text-slate-200 hover:bg-white/5'
                : 'border-emerald-200 text-slate-700 hover:bg-emerald-50 hover:text-[#173c35]'
            }`}>
            <LogOut className="w-3.5 h-3.5" /> Keluar
          </button>
        </div>
      </aside>

      {/* Konten */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1400px] mx-auto w-full">
        <header className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              {activeSection?.title ?? 'Halaman Admin'}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {activeSection?.description ?? 'Memeriksa izin akses akun Anda.'}
            </p>
          </div>
          <div className="flex lg:hidden gap-2 flex-shrink-0">
            <button type="button" onClick={onBackHome} aria-label="Ke beranda"
              className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button type="button" onClick={onLogout} aria-label="Keluar"
              className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {permissionApi.error && (
          <div role="alert" className={`${cardCls} p-8 text-center space-y-3`}>
            <p className="text-sm font-semibold text-red-600">{permissionApi.error.message}</p>
            <button type="button" onClick={permissionApi.reload} className={primaryBtnCls}>Coba Lagi</button>
          </div>
        )}

        {!permissionApi.loading && !permissionApi.error && allowedSections.length === 0 && (
          <div className={`${cardCls} p-8 text-center space-y-2`}>
            <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto" />
            <h2 className="font-extrabold text-slate-900">Tidak Ada Akses Admin</h2>
            <p className="text-sm text-slate-500">
              Role <b>{roleMeta(user.role).label}</b> belum diberi izin halaman admin.
              Minta admin mengatur izinnya di menu Role &amp; Izin.
            </p>
          </div>
        )}

        {activeSection?.id === 'dashboard' && <DashboardSection onNavigate={navigate} />}
        {activeSection?.id === 'pengguna' && (
          <UsersSection permissions={permissions} currentUserId={user.id} />
        )}
        {activeSection?.id === 'role-izin' && <RolesSection onSaved={permissionApi.reload} />}
        {activeSection?.id === 'mobil' && (
          <VehiclesSection permissions={permissions} locations={locations} />
        )}
        {activeSection?.id === 'transaksi' && <TransactionsSection permissions={permissions} />}
      </main>
    </div>
  );
}
