import { lazy, Suspense, useEffect, useState } from 'react';
import { MapPin, Palmtree, Building2, Landmark, Train } from 'lucide-react';
import { HUBS } from '../data/hubsData';
import { apiFetch } from '../lib/api';
// Leaflet besar: muat terpisah dari bundle awal.
const HubMap = lazy(() => import('./HubMap'));

export default function LocationsSection({ onSelectHub }) {
  // Mulai kosong + loading: data contoh tidak tampil seolah data asli.
  const [hubs, setHubs] = useState([]);
  const [hubsLoading, setHubsLoading] = useState(true);
  const [mapConfig, setMapConfig] = useState(null);
  const [usingFallback, setUsingFallback] = useState(false);
  const [selectedHubId, setSelectedHubId] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    // Peta terpadu: semua hub + konfigurasi tile OpenStreetMap dari backend.
    apiFetch('/api/locations/map', { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.data?.hubs) || result.data.hubs.length === 0) {
          throw new Error(result.error?.message || 'Lokasi gagal dimuat.');
        }
        setHubs(result.data.hubs);
        setMapConfig(result.data.map);
        setHubsLoading(false);
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setHubs(HUBS);
          setUsingFallback(true);
          setHubsLoading(false);
        }
      });
    return () => controller.abort();
  }, []);

  const getIcon = (iconName) => {
    switch (iconName) {
      case 'palmtree': return <Palmtree className="w-5 h-5 text-emerald-600" />;
      case 'building': return <Building2 className="w-5 h-5 text-blue-600" />;
      case 'landmark': return <Landmark className="w-5 h-5 text-indigo-600" />;
      case 'train': return <Train className="w-5 h-5 text-emerald-600" />;
      default: return <MapPin className="w-5 h-5 text-emerald-600" />;
    }
  };

  const getIconBg = (color) => {
    switch (color) {
      case 'teal': return 'bg-teal-50 border-teal-100';
      case 'emerald':
      case 'purple': return 'bg-emerald-50 border-emerald-100'; // 'purple' = data lama backend
      case 'blue': return 'bg-blue-50 border-blue-100';
      case 'indigo': return 'bg-indigo-50 border-indigo-100';
      default: return 'bg-emerald-50 border-emerald-100';
    }
  };

  return (
    <section id="lokasi-hub" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-20 scroll-mt-24">
      <div className="text-center max-w-2xl mx-auto mb-10">
        <span className="inline-block bg-emerald-100 text-emerald-700 text-[10px] font-extrabold uppercase tracking-widest px-3 py-1 rounded-full mb-2">
          JANGKAUAN LUAS LAYANAN
        </span>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Lokasi Rental Rent-Go
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          Semua hub dalam satu peta. Klik pin atau kartu kota untuk melihat lokasinya,
          lalu pilih kota untuk melihat ketersediaan kendaraan rental.
        </p>
        {hubsLoading && (
          <p className="text-xs text-slate-500 mt-2" role="status">Memuat lokasi hub…</p>
        )}
        {usingFallback && (
          <p className="text-xs text-amber-700 mt-2" role="status">
            Data lokasi backend kosong atau tidak tersambung. Menampilkan data contoh.
          </p>
        )}
      </div>

      <div className="mb-6">
        {hubsLoading ? (
          <div className="h-[380px] w-full rounded-3xl border border-emerald-100 bg-slate-100 animate-pulse grid place-items-center text-sm text-slate-500" role="status">
            Memuat peta hub…
          </div>
        ) : (
          <Suspense fallback={<div className="h-[380px] w-full rounded-3xl border border-emerald-100 bg-slate-100 animate-pulse" role="status" aria-label="Memuat peta" />}>
            <HubMap
              hubs={hubs}
              tileUrl={mapConfig?.tileUrl}
              attribution={mapConfig?.attribution}
              selectedHubId={selectedHubId}
              onSelectHub={(hub) => setSelectedHubId(hub.id)}
              onPickCity={(hub) => { setSelectedHubId(hub.id); onSelectHub?.(hub); }}
            />
          </Suspense>
        )}
        <p className="text-[11px] text-slate-500 mt-2 text-center">
          Titik perkiraan pusat kota · Peta © OpenStreetMap contributors (gratis, tanpa API key)
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
        {hubs.map((hub) => {
          const selected = hub.id === selectedHubId;
          return (
            <article
              key={hub.id}
              className={`group bg-white rounded-2xl p-4 sm:p-5 border shadow-sm hover:shadow-md transition-all duration-200 flex flex-col items-center text-center ${
                selected
                  ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                  : 'border-emerald-100/70 hover:border-emerald-300'
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedHubId(selected ? null : hub.id)}
                className="flex flex-col items-center"
                aria-pressed={selected}
              >
                <span className={`w-12 h-12 rounded-2xl flex items-center justify-center border mb-3.5 group-hover:scale-110 transition duration-200 ${getIconBg(hub.color)}`}>
                  {getIcon(hub.icon)}
                </span>
                <span className="text-sm font-extrabold text-slate-900 group-hover:text-emerald-700 transition">
                  {hub.code}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 font-medium line-clamp-1">
                  {hub.name}
                </span>
              </button>
              <span className="mt-4 text-[10px] font-extrabold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                {hub.status}
              </span>
              {typeof hub.vehicleCount === 'number' && (
                <span className="mt-1.5 text-[11px] font-semibold text-slate-500">
                  {hub.vehicleCount} unit di hub ini
                </span>
              )}
              <button
                type="button"
                onClick={() => onSelectHub?.(hub)}
                className="mt-3 text-xs font-bold text-slate-600 hover:text-emerald-700"
              >
                Pilih kota
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
