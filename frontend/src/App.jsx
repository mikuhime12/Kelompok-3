import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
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
import { HUBS } from './data/hubsData';
import { apiFetch } from './lib/api';
import { defaultRange } from './lib/datetime';
import { useApi, useDebounced } from './hooks/useApi';

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [route, setRoute] = useState(() => window.location.pathname);
  const isLoggedIn = Boolean(user);
  const [authMode, setAuthMode] = useState(null);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const savedTheme = localStorage.getItem('rent-go-theme');
    if (savedTheme) return savedTheme === 'dark';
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
  const [isLookupOpen, setIsLookupOpen] = useState(false);
  const canOpenAdmin = user?.role === 'admin';
  const isAdminRoute = route === '/admin' || route.startsWith('/admin/');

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
    localStorage.setItem('rent-go-theme', isDarkMode ? 'dark' : 'light');
  }, [isDarkMode]);

  const toggleDarkMode = () => setIsDarkMode((currentMode) => !currentMode);

  useEffect(() => {
    const onPopState = () => setRoute(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (path) => {
    window.history.pushState(null, '', path);
    setRoute(path);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/me')
      .then(async (response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled) setUser(data?.user ?? null);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/logout', { method: 'POST' });
    } catch {
      // Clear the local UI even if the API is temporarily unreachable.
    }
    setUser(null);
    setIsHistoryOpen(false);
  };

  // Semua filter dikirim ke GET /api/vehicles; stok & ketersediaan dicek server per kota dan tanggal.
  const vehiclesPath = useMemo(() => {
    const params = new URLSearchParams({ limit: '100' });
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
  }, [cityId, activeCategory, rentalType, selectedVehicleType, debouncedQuery, appliedRange]);

  const fleet = useApi(vehiclesPath);
  const vehicles = fleet.data ?? [];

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
            isDarkMode={isDarkMode}
            onToggleDarkMode={toggleDarkMode}
          />
          {authMode && (
            <LoginScreen
              key={authMode}
              initialMode={authMode}
              onLogin={(authenticatedUser) => {
                setUser(authenticatedUser);
                setAuthMode(null);
                if (authenticatedUser?.role === 'admin') navigateTo('/admin');
              }}
              onClose={() => setAuthMode(null)}
              isDarkMode={isDarkMode}
              onToggleDarkMode={toggleDarkMode}
            />
          )}
        </>
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf9fe] text-slate-800 font-sans selection:bg-purple-100 selection:text-purple-900 flex flex-col">
      {/* Top Navigation */}
      <Navbar 
        onSelectCategory={handleSelectNavCategory}
        onLogout={handleLogout}
        onOpenHistory={() => setIsHistoryOpen(true)}
        onOpenAuth={setAuthMode}
        onOpenAdmin={() => navigateTo('/admin')}
        onOpenLookup={() => setIsLookupOpen(true)}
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

      {authMode && (
        <LoginScreen
          key={authMode}
          initialMode={authMode}
          onLogin={(authenticatedUser) => {
            setUser(authenticatedUser);
            setAuthMode(null);
            if (authenticatedUser?.role === 'admin') navigateTo('/admin');
          }}
          onClose={() => setAuthMode(null)}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
        />
      )}

    </div>
  );
}
