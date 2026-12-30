import { useState } from 'react';
import { Users, Gauge, Fuel, Zap } from 'lucide-react';
import { CATEGORIES } from '../data/fleetData';

export default function FleetSection({ 
  vehicles, 
  activeCategory, 
  setActiveCategory, 
  onSelectVehicle,
  loading = false,
  error = null,
  onRetry,
  dateFiltered = false
}) {
  const [visibleCount, setVisibleCount] = useState(6);
  const formatPrice = (price) => {
    return 'Rp ' + price.toLocaleString('id-ID');
  };
  const visibleVehicles = vehicles.slice(0, visibleCount);

  const getBadgeStyle = (badgeColor) => {
    switch (badgeColor) {
      case 'emerald':
        return 'bg-emerald-600/90 text-white border-white/25';
      case 'purple':
        return 'bg-emerald-600/90 text-white border-white/25';
      case 'amber':
        return 'bg-amber-500/95 text-slate-950 border-white/25';
      case 'blue':
        return 'bg-blue-600/90 text-white border-white/25';
      default:
        return 'bg-slate-800/85 text-white border-white/25';
    }
  };

  return (
    <section id="armada" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-20 scroll-mt-24">
      
      {/* Header and Filter Category Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
        <div>
          <span className="inline-block bg-emerald-100 text-emerald-700 text-[10px] font-extrabold uppercase tracking-widest px-3 py-1 rounded-full mb-2">
            PILIHAN TERFAVORIT
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {dateFiltered ? 'Armada Tersedia untuk Jadwal Anda' : 'Armada Siap Jalan Hari Ini'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-xl">
            Semua unit telah melewati 25 titik inspeksi kebersihan dan sanitasi semi-dalam.
          </p>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-2 lg:pb-0 scrollbar-none">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={activeCategory === cat}
              onClick={() => {
                setVisibleCount(6);
                setActiveCategory(cat);
              }}
              className={`whitespace-nowrap px-4 py-2 rounded-full text-xs font-bold transition-all ${
                activeCategory === cat
                  ? 'bg-[#12211d] text-white shadow-sm'
                  : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200/80'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {loading ? 'Memuat armada...' : error ? 'Gagal memuat armada.' : `${vehicles.length} kendaraan ditemukan.`}
      </p>

      {/* Grid of Vehicles */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden animate-pulse">
              <div className="aspect-[16/10] bg-slate-100" />
              <div className="p-5 space-y-3">
                <div className="h-4 w-2/3 bg-slate-100 rounded" />
                <div className="h-3 w-full bg-slate-100 rounded" />
                <div className="h-10 w-full bg-slate-100 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="bg-white rounded-3xl p-12 text-center border border-red-200">
          <p className="text-red-600 font-semibold text-sm">{error.message}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold"
          >
            Coba Lagi
          </button>
        </div>
      ) : vehicles.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-slate-200">
          <p className="text-slate-500 font-medium text-sm">
            {dateFiltered
              ? 'Tidak ada kendaraan yang tersedia di kota dan waktu yang dipilih. Coba ubah tanggal atau kota.'
              : 'Tidak ada kendaraan yang sesuai dengan kriteria pencarian atau kategori ini.'}
          </p>
          <button
            type="button"
            onClick={() => setActiveCategory('Semua')}
            className="mt-4 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold"
          >
            Tampilkan Semua Armada
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleVehicles.map((car) => (
            <div
              key={car.id}
              role="button"
              tabIndex={0}
              aria-label={`Pilih ${car.name}`}
              onClick={() => onSelectVehicle(car)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectVehicle(car);
                }
              }}
              className="group cursor-pointer bg-white rounded-2xl border border-slate-200/80 hover:border-emerald-300 shadow-sm hover:shadow-xl hover:shadow-emerald-900/5 transition-all duration-300 flex flex-col justify-between overflow-hidden"
            >
              <div>
                {/* Image Container with Badges */}
                <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
                  <img
                    src={car.image}
                    alt={car.name}
                    onError={(e) => {
                      if (car.fallbackImage && e.target.src !== car.fallbackImage) {
                        e.target.src = car.fallbackImage;
                      }
                    }}
                    className={`w-full h-full ${
                      car.id === 'honda-pcx-160' ? 'object-contain p-2' : 'object-cover object-center'
                    } group-hover:scale-105 transition-transform duration-500`}
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900/30 via-transparent to-transparent pointer-events-none" />

                  {/* Top Badges */}
                  <div className="absolute top-3 inset-x-3 flex items-center justify-between pointer-events-none">
                    <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border shadow-sm backdrop-blur-sm ${getBadgeStyle(car.badgeColor)}`}>
                      {car.badge}
                    </span>
                    <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-slate-900/80 text-white border border-white/25 shadow-sm backdrop-blur-sm">
                      Tahun {car.year}
                    </span>
                  </div>
                </div>

                {/* Car Details */}
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <h3 className="text-base font-extrabold text-slate-900 group-hover:text-emerald-700 transition">
                      {car.name}
                    </h3>
                  </div>

                  <p className="text-xs text-slate-500 line-clamp-1 mb-4">
                    {car.description}
                  </p>

                  {/* Specs Row */}
                  <div className="grid grid-cols-3 gap-2 py-2.5 px-3 bg-slate-50/80 rounded-xl border border-slate-100 text-[11px] text-slate-600 font-semibold mb-4">
                    <div className="flex items-center gap-1.5 truncate">
                      <Users className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                      <span className="truncate">{car.seats}</span>
                    </div>

                    <div className="flex items-center gap-1.5 truncate">
                      <Gauge className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                      <span className="truncate">{car.transmission}</span>
                    </div>

                    <div className="flex items-center gap-1.5 truncate">
                      {car.fuel.includes('Listrik') ? (
                        <Zap className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                      ) : (
                        <Fuel className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                      )}
                      <span className="truncate">{car.fuel}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Price & Action Button Footer */}
              <div className="p-5 pt-0">
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 block -mb-0.5">
                      Mulai dari
                    </span>
                    <div className="flex items-baseline gap-1">
                      <span className="text-base font-extrabold text-slate-900 tracking-tight">
                        {formatPrice(car.price)}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">
                        {car.priceUnit}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(event) => { event.stopPropagation(); onSelectVehicle(car); }}
                    className="bg-[#12211d] hover:bg-emerald-900 active:scale-95 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition duration-150 shadow-sm"
                  >
                    Sewa Sekarang
                  </button>
                </div>
              </div>

            </div>
          ))}
        </div>
      )}

      {!loading && !error && vehicles.length > visibleCount && (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((count) => count + 6)}
            className="px-5 py-3 rounded-xl bg-white border border-slate-200 text-sm font-bold text-slate-700 hover:border-emerald-300 hover:text-emerald-700 transition"
          >
            Tampilkan lebih banyak ({vehicles.length - visibleCount} lagi)
          </button>
        </div>
      )}

    </section>
  );
}
