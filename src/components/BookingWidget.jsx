import { useId, useState } from 'react';
import { 
  MapPin, 
  Calendar, 
  Car, 
  Bike, 
  CheckCircle2, 
  Search,
  ChevronDown
} from 'lucide-react';
import { defaultRange, nowWibInput, validateRange } from '../lib/datetime';

export default function BookingWidget({
  onSearch,
  locations = [],
  locationsNotice = '',
  cityId,
  onCityChange,
  initialRange,
  selectedVehicleType,
  setSelectedVehicleType,
  rentalType,
  setRentalType
}) {
  const uid = useId();
  const [range] = useState(() => initialRange ?? defaultRange());
  const [pickupAt, setPickupAt] = useState(range.pickupAt);
  const [returnAt, setReturnAt] = useState(range.returnAt);
  const [error, setError] = useState('');

  const handlePickupChange = (value) => {
    setPickupAt(value);
    setError('');
    // Jaga agar waktu kembali selalu setelah waktu ambil.
    if (value && returnAt && returnAt <= value) {
      const next = new Date(new Date(`${value}:00+07:00`).getTime() + 86_400_000 + 7 * 3600 * 1000);
      setReturnAt(next.toISOString().slice(0, 16));
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const message = validateRange(pickupAt, returnAt);
    if (message) {
      setError(message);
      return;
    }
    setError('');
    onSearch?.({
      cityId,
      rentalType,
      vehicleType: selectedVehicleType,
      pickupAt,
      returnAt
    });
    const fleetSection = document.getElementById('armada');
    if (fleetSection) {
      fleetSection.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-16">
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-purple-100/90 shadow-xl shadow-purple-950/5">
        
        {/* Top Header Switch / Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100">
          
          {/* Driver options are only available for cars. */}
          {selectedVehicleType !== 'motor' ? (
            <div className="inline-flex p-1 bg-slate-100/80 rounded-full border border-slate-200/60 self-start">
              <button
                type="button"
                onClick={() => setRentalType('self')}
                className={`px-4 sm:px-5 py-2 rounded-full text-xs font-bold transition-all ${
                  rentalType === 'self'
                    ? 'bg-[#0e0c1f] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lepas Kunci (Self Drive)
              </button>
              <button
                type="button"
                onClick={() => setRentalType('driver')}
                className={`px-4 sm:px-5 py-2 rounded-full text-xs font-bold transition-all ${
                  rentalType === 'driver'
                    ? 'bg-[#0e0c1f] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dengan Supir (With Driver)
              </button>
            </div>
          ) : null}

          {/* Vehicle type tabs */}
          <div className="flex items-center gap-2 self-start sm:self-auto overflow-x-auto pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => setSelectedVehicleType('car')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all border ${
                selectedVehicleType === 'car'
                  ? 'bg-purple-50 text-purple-700 border-purple-200 shadow-sm'
                  : 'bg-white text-slate-500 border-transparent hover:border-slate-200 hover:text-slate-800'
              }`}
            >
              <Car className="w-3.5 h-3.5" />
              <span>Mobil</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedVehicleType('motor')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all border ${
                selectedVehicleType === 'motor'
                  ? 'bg-purple-50 text-purple-700 border-purple-200 shadow-sm'
                  : 'bg-white text-slate-500 border-transparent hover:border-slate-200 hover:text-slate-800'
              }`}
            >
              <Bike className="w-3.5 h-3.5" />
              <span>Motor</span>
            </button>

          </div>

        </div>

        {/* Inputs Form */}
        <form onSubmit={handleSearchSubmit} className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-center">
            
            {/* Rental city */}
            <div className="bg-slate-50/70 hover:bg-slate-50 border border-slate-200/80 rounded-2xl p-3 sm:p-3.5 transition group focus-within:ring-2 focus-within:ring-purple-500/20 focus-within:border-purple-300">
              <label htmlFor={`${uid}-city`} className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                KOTA RENTAL
              </label>
              <div className="relative flex items-center">
                <MapPin className="w-4 h-4 text-purple-600 mr-2 flex-shrink-0" />
                <select
                  id={`${uid}-city`}
                  value={cityId}
                  onChange={(e) => onCityChange?.(e.target.value)}
                  className="w-full bg-transparent text-xs sm:text-sm font-bold text-slate-800 focus:outline-none cursor-pointer pr-5 appearance-none truncate"
                >
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id} className="text-slate-900 font-normal">
                      {loc.city}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-0 pointer-events-none" />
              </div>
            </div>

            {/* Input 2: Tanggal & Jam Ambil */}
            <div className="bg-slate-50/70 hover:bg-slate-50 border border-slate-200/80 rounded-2xl p-3 sm:p-3.5 transition group focus-within:ring-2 focus-within:ring-purple-500/20 focus-within:border-purple-300">
              <label htmlFor={`${uid}-pickup`} className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                TANGGAL & JAM AMBIL (WIB)
              </label>
              <div className="flex items-center">
                <Calendar className="w-4 h-4 text-purple-600 mr-2 flex-shrink-0" />
                <input
                  id={`${uid}-pickup`}
                  type="datetime-local"
                  required
                  step={900}
                  min={nowWibInput()}
                  value={pickupAt}
                  onChange={(e) => handlePickupChange(e.target.value)}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `${uid}-error` : undefined}
                  className="w-full bg-transparent text-xs sm:text-sm font-bold text-slate-800 focus:outline-none cursor-pointer"
                />
              </div>
            </div>

            {/* Input 3: Tanggal & Jam Kembali */}
            <div className="bg-slate-50/70 hover:bg-slate-50 border border-slate-200/80 rounded-2xl p-3 sm:p-3.5 transition group focus-within:ring-2 focus-within:ring-purple-500/20 focus-within:border-purple-300">
              <label htmlFor={`${uid}-return`} className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                TANGGAL & JAM KEMBALI (WIB)
              </label>
              <div className="flex items-center">
                <Calendar className="w-4 h-4 text-purple-600 mr-2 flex-shrink-0" />
                <input
                  id={`${uid}-return`}
                  type="datetime-local"
                  required
                  step={900}
                  min={pickupAt || nowWibInput()}
                  value={returnAt}
                  onChange={(e) => { setReturnAt(e.target.value); setError(''); }}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `${uid}-error` : undefined}
                  className="w-full bg-transparent text-xs sm:text-sm font-bold text-slate-800 focus:outline-none cursor-pointer"
                />
              </div>
            </div>

            {/* Button: Cari Kendaraan Tersedia */}
            <div>
              <button
                type="submit"
                className="w-full bg-gradient-to-r from-[#6320ee] to-[#5113d9] hover:from-[#571ad6] hover:to-[#450ec2] active:scale-[0.98] text-white font-bold text-xs sm:text-sm py-4 px-4 rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-purple-600/25 transition duration-200"
              >
                <Search className="w-4 h-4" />
                <span>Cari Kendaraan Tersedia</span>
              </button>
            </div>

          </div>
          {locationsNotice && (
            <p role="status" className="mt-3 text-xs text-slate-500">{locationsNotice}</p>
          )}
          {error && (
            <p id={`${uid}-error`} role="alert" className="mt-3 text-xs font-semibold text-red-600">
              {error}
            </p>
          )}
        </form>

        {/* Bottom Status / Guarantee Line */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-5 mt-5 border-t border-slate-100 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6 font-medium">
            <div className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Gratis Pembatalan s/d 24 Jam</span>
            </div>
            <div className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Unit Terawat 2022-2024</span>
            </div>
          </div>

          <div className="text-slate-400 text-[11px] sm:text-right">
            Tersedia pilihan durasi sewa harian hingga bulanan.
          </div>
        </div>

      </div>
    </div>
  );
}
