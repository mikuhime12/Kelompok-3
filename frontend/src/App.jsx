import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Navbar from './components/Navbar';
import LoginScreen from './components/LoginScreen';
import Hero from './components/Hero';
import BookingWidget from './components/BookingWidget';
import FleetSection from './components/FleetSection';
import LocationsSection from './components/LocationsSection';
import Footer from './components/Footer';
import BookingModal from './components/BookingModal';
import HistoryModal from './components/HistoryModal';
const AdminPage = lazy(() => import('./pages/AdminPage'));
import OrderLookupModal from './components/OrderLookupModal';
import ChangePasswordModal from './components/ChangePasswordModal';
import { HUBS } from './data/hubsData';
import { apiFetch, apiJson } from './lib/api';
import { onSessionExpired } from './lib/authEvents';
import { defaultRange } from './lib/datetime';
import { useApi, useDebounced } from './hooks/useApi';
import { isAdminRoute as isAdminPath, isKnownRoute, stripBase, withBase } from './lib/routing';

const BASE_PATH = import.meta.env.BASE_URL || '/';
const currentRoute = () => stripBase(window.location.pathname, BASE_PATH);

// Pulihkan rute dari fallback 404.html (host statis tanpa rewrite, mis.
// GitHub Pages): refresh /admin diarahkan ke beranda dengan rute tersimpan.
const initialRoute = () => {
  try {
    const redirect = sessionStorage.getItem('rent-go-redirect');
    if (redirect) {
      sessionStorage.removeItem('rent-go-redirect');
      const target = new URL(redirect, window.location.origin);
      if (target.pathname !== window.location.pathname) {
        window.history.replaceState(null, '', target.pathname + target.search + target.hash);
      }
    }
  } catch {
    // penyimpanan browser tidak tersedia
  }
  return currentRoute();
};

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [route, setRoute] = useState(initialRoute);
  const isLoggedIn = Boolean(user);
  const [authMode, setAuthMode] = useState(() =>
    new URLSearchParams(window.location.search).get('resetToken') ? 'reset' : null,
  );
  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      const savedTheme = localStorage.getItem('rent-go-theme');
      if (savedTheme) return savedTheme === 'dark';
    } catch {
      // penyimpanan browser tidak tersedia (mode privat dsb.)
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('Semua');
  const [rentalType, setRentalType] = useState('self'); // 'self' | 'driver'
  const [selectedVehicleType, setSelectedVehicleType] = useState('car');
  
  // Modals state
  const [selectedVehicleForBooking, setSelectedVehicleForBooking] = useState(null);
  const [cityId, setCityId] = useState('jakarta');
  const [initialRange] = useState(defaultRange);
  const [appliedRange, setAppliedRange] = useState(null); // diisi setelah pengguna menekan "Cari"
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [resetToken, setResetToken] = useState(
    () => new URLSearchParams(window.location.search).get('resetToken') ?? '',
  );
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [isLookupOpen, setIsLookupOpen] = useState(false);
  const canOpenAdmin = user?.role === 'admin';
  const isAdminRoute = isAdminPath(route);

  // Data dari backend
  const { data: locationData, error: locationError, loading: locationsLoading } = useApi('/api/locations');
  const locations = locationData ?? HUBS;
  const history = useApi(user ? '/api/bookings/mine' : null);
  const debouncedQuery = useDebounced(searchQuery, 350);

  useEffect(() => {
    // Riwayat lama disimpan di perangkat (tercampur antar pengguna); kini riwayat berasal dari akun.
    try {
      localStorage.removeItem('rent-go-booking-history');
    } catch {
      // penyimpanan browser tidak tersedia
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    document.documentElement.style.colorScheme = isDarkMode ? 'dark' : 'light';
    try {
      localStorage.setItem('rent-go-theme', isDarkMode ? 'dark' : 'light');
    } catch {
      // tema tetap berlaku untuk sesi ini walau tidak tersimpan
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => setIsDarkMode((currentMode) => !currentMode);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verifyToken');
    const reset = params.get('resetToken');
    if (!verifyToken && !reset) return;
    params.delete('verifyToken');
    params.delete('resetToken');
    const query = params.toString();
    window.history.replaceState(
      null, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash,
    );
    if (reset) return; // mode reset sudah dibuka dari state awal
    apiJson('/api/verify-email', { method: 'POST', json: { token: verifyToken } })
      .then((data) => {
        setAuthNotice(data.message || 'Email berhasil diverifikasi. Silakan login.');
        setAuthMode('login');
      })
      .catch((error) => setAuthNotice(error.message || 'Verifikasi email gagal.'));
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(currentRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (path) => {
    window.history.pushState(null, '', withBase(path, BASE_PATH));
    setRoute(path);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/me')
      .then(async (response) => {
        if (response.ok) return response.json();
        // 401 = memang belum login (normal, tanpa peringatan).
        // Status lain = server bermasalah, beri tahu pengguna.
        if (response.status !== 401 && !cancelled) {
          setAuthNotice('Server sedang bermasalah; status login belum dapat diperiksa.');
        }
        return null;
      })
      .then((data) => {
        if (!cancelled) setUser(data?.user ?? null);
      })
      .catch(() => {
        // Backend mati/CORS/timeout berbeda dari belum login.
        if (!cancelled) {
          setUser(null);
          setAuthNotice('Tidak dapat terhubung ke server; status login belum dapat diperiksa.');
        }
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sesi kedaluwarsa di tengah pemakaian (401 global dari api.js):
  // bersihkan user sekali dan arahkan login lagi.
  const userRef = useRef(null);
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => onSessionExpired(() => {
    if (!userRef.current) return;
    setUser(null);
    setIsHistoryOpen(false);
    setAuthNotice('Sesi Anda telah berakhir. Silakan login lagi.');
    setAuthMode('login');
  }), []);

  const handleLogout = async () => {
    try {
      const response = await apiFetch('/api/logout', { method: 'POST' });
      // 401 berarti sesi memang sudah berakhir: UI boleh dibersihkan.
      if (!response.ok && response.status !== 401) throw new Error('logout gagal');
    } catch {
      // Jangan pura-pura keluar: sesi server mungkin masih aktif.
      setAuthNotice('Gagal keluar karena server tidak terjangkau. Anda masih login; coba lagi.');
      return;
    }
    setUser(null);
    setIsHistoryOpen(false);
  };

  // Paginasi katalog di sisi server: 6 kendaraan per halaman.
  // Halaman terikat pada kunci filter, jadi mengubah pencarian/filter
  // otomatis kembali ke halaman 1 tanpa permintaan sisa ke halaman lama.
  const filterKey = [cityId, activeCategory, rentalType, selectedVehicleType,
    debouncedQuery.trim(), appliedRange?.pickupAt ?? '', appliedRange?.returnAt ?? ''].join('|');
  const [pageState, setPageState] = useState({ key: '', page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (nextPage) => setPageState({ key: filterKey, page: nextPage });

  // Semua filter dikirim ke GET /api/vehicles; stok & ketersediaan dicek server per kota dan tanggal.
  const vehiclesPath = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: '6' });
    if (cityId) params.set('cityId', cityId);
    if (activeCategory === 'Mobil') {
      params.set('type', 'car');
      params.set('category', 'Mobil');
    } else if (activeCategory === 'Mobil Listrik') {
      params.set('type', 'car');
      params.set('category', 'Mobil Listrik (EV)');
    } else if (activeCategory === 'Motor') {
      params.set('type', 'motor');
    }
    if (rentalType === 'driver' && selectedVehicleType !== 'motor') params.set('rentalType', 'driver');
    if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
    if (appliedRange) {
      params.set('pickupAt', appliedRange.pickupAt);
      params.set('returnAt', appliedRange.returnAt);
    }
    return `/api/vehicles?${params.toString()}`;
  }, [cityId, activeCategory, rentalType, selectedVehicleType, debouncedQuery, appliedRange, page]);

  const fleet = useApi(vehiclesPath);
  const vehicles = fleet.data ?? [];
  const totalVehicles = fleet.meta?.total ?? vehicles.length;
  const totalPages = fleet.meta?.totalPages ?? 1;

  // Tampilan halaman dijaga tidak melewati total halaman bila stok menyusut.
  const displayPage = Math.min(page, Math.max(totalPages, 1));

  const handleBookingSearch = (searchData) => {
    setSelectedVehicleType(searchData.vehicleType);
    if (searchData.vehicleType === 'motor') {
      setRentalType('self');
    }
    setActiveCategory(searchData.vehicleType === 'motor' ? 'Motor' : 'Mobil');
    setCityId(searchData.cityId);
    setAppliedRange({ pickupAt: searchData.pickupAt, returnAt: searchData.returnAt });
  };

  const handleSelectHub = (hub) => {
    setCityId(hub.id);
    const bookingWidget = document.getElementById('booking-widget');
    if (bookingWidget) {
      bookingWidget.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSelectNavCategory = (category) => {
    if (category === 'Sewa Motor') {
      setSelectedVehicleType('motor');
      setRentalType('self');
      setActiveCategory('Motor');
    } else {
      setSelectedVehicleType('car');
      setActiveCategory(category);
    }
  };


  const authModals = (
    <>
      {authMode && (
        <LoginScreen
          key={authMode}
          initialMode={authMode}
          resetToken={resetToken}
          onLogin={(authenticatedUser) => {
            setUser(authenticatedUser);
            setAuthMode(null);
            setResetToken('');
            if (authenticatedUser?.role === 'admin') navigateTo('/admin');
          }}
          onClose={() => { setAuthMode(null); setResetToken(''); }}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
        />
      )}
      {changePasswordOpen && user && (
        <ChangePasswordModal
          user={user}
          onClose={() => setChangePasswordOpen(false)}
          onChanged={(updatedUser) => {
            setUser(updatedUser);
            setChangePasswordOpen(false);
            setAuthNotice('Password berhasil diganti.');
          }}
        />
      )}
      {authNotice && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[80] max-w-md w-[calc(100%-2rem)] rounded-2xl bg-[#173c35] text-white px-5 py-4 shadow-2xl flex items-start gap-3"
        >
          <p className="text-sm font-semibold flex-1">{authNotice}</p>
          <button
            type="button"
            onClick={() => setAuthNotice('')}
            className="text-white/70 hover:text-white text-sm font-bold"
            aria-label="Tutup pemberitahuan"
          >
            ✕
          </button>
        </div>
      )}
    </>
  );

  if (!isKnownRoute(route)) {
    return (
      <main className="min-h-screen bg-[#f4f5ef] text-slate-800 font-sans grid place-items-center p-6">
        <div className="max-w-md text-center space-y-4">
          <p className="text-5xl font-extrabold text-[#173c35] dark:text-[#d5f36a]">404</p>
          <h1 className="text-xl font-extrabold text-slate-900">Halaman tidak ditemukan</h1>
          <p className="text-sm text-slate-500">
            Alamat <span className="font-mono break-all">{route}</span> tidak ada di Rent-Go.
          </p>
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="inline-flex items-center gap-1.5 bg-[#173c35] hover:bg-[#20564b] text-white text-xs font-bold px-4 py-2.5 rounded-xl transition"
          >
            Kembali ke Beranda
          </button>
        </div>
        {authModals}
      </main>
    );
  }

  if (isAdminRoute) {
    return (
      <Suspense fallback={<div className="min-h-screen grid place-items-center text-slate-500">Memuat halaman admin…</div>}>
        <>
          <AdminPage
            user={user}
            authLoading={authLoading}
            locations={locations}
            onLogout={handleLogout}
            onBackHome={() => navigateTo('/')}
            onOpenAuth={setAuthMode}
            onOpenChangePassword={() => setChangePasswordOpen(true)}
            isDarkMode={isDarkMode}
            onToggleDarkMode={toggleDarkMode}
          />
          {authModals}
        </>
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f5ef] text-slate-800 font-sans selection:bg-emerald-100 selection:text-emerald-900 flex flex-col">
      {/* Top Navigation */}
      <Navbar 
        onSelectCategory={handleSelectNavCategory}
        onLogout={handleLogout}
        onOpenHistory={() => setIsHistoryOpen(true)}
        onOpenAuth={setAuthMode}
        onOpenAdmin={() => navigateTo('/admin')}
        onOpenLookup={() => setIsLookupOpen(true)}
        onOpenChangePassword={() => setChangePasswordOpen(true)}
        authLoading={authLoading}
        isAdmin={canOpenAdmin}
        isLoggedIn={isLoggedIn}
        historyCount={history.data?.length ?? 0}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
      />

      <main className="flex-grow">
        {/* Hero Section */}
        <Hero 
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onSearchSubmit={() => {}}
        />

        {/* Main Booking Search Widget */}
        <div id="booking-widget">
          <BookingWidget 
            locations={locations}
            locationsNotice={
              locationError
                ? 'Daftar kota gagal dimuat dari server, memakai data bawaan. Ketersediaan tetap dicek saat pencarian.'
                : locationsLoading ? 'Memuat daftar kota…' : ''
            }
            cityId={cityId}
            onCityChange={setCityId}
            initialRange={initialRange}
            rentalType={rentalType}
            setRentalType={setRentalType}
            selectedVehicleType={selectedVehicleType}
            setSelectedVehicleType={(type) => {
              setSelectedVehicleType(type);
              if (type === 'motor') {
                setRentalType('self');
                setActiveCategory('Motor');
              } else if (activeCategory === 'Motor') {
                setActiveCategory('Mobil');
              }
            }}
            onSearch={handleBookingSearch}
          />
        </div>

        {/* Fleet Showcase Grid */}
        <FleetSection 
          vehicles={vehicles}
          loading={fleet.loading}
          error={fleet.error}
          onRetry={fleet.reload}
          dateFiltered={Boolean(appliedRange)}
          activeCategory={activeCategory}
          setActiveCategory={(category) => {
            setSelectedVehicleType(category === 'Motor' ? 'motor' : 'car');
            if (category === 'Motor') {
              setRentalType('self');
            }
            setActiveCategory(category);
          }}
          onSelectVehicle={(car) => setSelectedVehicleForBooking(car)}
          page={displayPage}
          totalPages={totalPages}
          totalVehicles={totalVehicles}
          onPageChange={setPage}
        />

        {/* Location Hubs */}
        <LocationsSection 
          onSelectHub={handleSelectHub}
        />

      </main>

      {/* Footer */}
      <Footer onSelectCategory={handleSelectNavCategory} />

      {/* Booking Interactive Modal */}
      <BookingModal 
        key={`${selectedVehicleForBooking?.id ?? 'closed'}-${Boolean(selectedVehicleForBooking)}`}
        vehicle={selectedVehicleForBooking}
        isOpen={!!selectedVehicleForBooking}
        onClose={() => setSelectedVehicleForBooking(null)}
        search={{ cityId, rentalType, ...(appliedRange ?? {}) }}
        locations={locations}
        user={user}
        onOpenAuth={setAuthMode}
        onBooked={() => {
          history.reload();
          fleet.reload();
        }}
      />

      <HistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        user={user}
        history={history}
      />

      <OrderLookupModal isOpen={isLookupOpen} onClose={() => setIsLookupOpen(false)} />

      {authModals}

    </div>
  );
}
