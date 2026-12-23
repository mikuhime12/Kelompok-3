import {
  Banknote, CalendarClock, CarFront, CircleDollarSign, Clock3, History,
  TrendingUp, Users, Wallet,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { statusMeta } from '../../lib/bookingStatus';
import { formatDateTime, formatRupiah } from '../../lib/datetime';
import { cardCls, initials, paymentMeta, roleMeta } from './shared';
import { Badge, State } from './ui';

const monthLabel = (month) => {
  const [year, m] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { month: 'short', year: '2-digit' })
    .format(new Date(year, m - 1, 1));
};

const STATUS_COLORS = {
  pending_confirmation: '#f59e0b',
  expired: '#ea580c',
  confirmed: '#3b82f6',
  ongoing: '#7c3aed',
  completed: '#10b981',
  cancelled: '#94a3b8',
  rejected: '#ef4444',
};

function StatCard({ icon: Icon, label, value, hint, accent = 'bg-emerald-50 text-emerald-700' }) {
  return (
    <div className={`${cardCls} p-5`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 truncate">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
        </div>
        <span className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${accent}`}>
          <Icon className="w-5 h-5" />
        </span>
      </div>
    </div>
  );
}

function MonthlyChart({ monthly }) {
  const maxRevenue = Math.max(1, ...monthly.map((m) => m.revenue));
  return (
    <div className={`${cardCls} p-5 sm:p-6`}>
      <div className="flex items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">Grafik Pendapatan &amp; Pemesanan</h3>
          <p className="text-xs text-slate-500">6 bulan terakhir</p>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
          <TrendingUp className="w-4 h-4" /> {formatRupiah(monthly.reduce((n, m) => n + m.revenue, 0))}
        </span>
      </div>
      <div className="flex items-end gap-2 sm:gap-4 h-44" role="img"
        aria-label={monthly.map((m) => `${monthLabel(m.month)}: ${m.bookings} pemesanan, ${formatRupiah(m.revenue)}`).join('; ')}>
        {monthly.map((m) => (
          <div key={m.month} className="flex-1 flex flex-col items-center gap-2 min-w-0 h-full justify-end">
            <span className="text-[10px] font-bold text-slate-500">{m.bookings}×</span>
            <div
              className="w-full max-w-12 rounded-t-xl bg-gradient-to-t from-[#173c35] to-[#2f7d5f] transition-all"
              style={{ height: `${Math.max(3, (m.revenue / maxRevenue) * 72)}%` }}
              title={`${monthLabel(m.month)} — ${formatRupiah(m.revenue)}`}
            />
            <span className="text-[10px] font-semibold text-slate-500">{monthLabel(m.month)}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-slate-500">Tinggi batang = pendapatan bulan itu · angka di atas = jumlah pemesanan.</p>
    </div>
  );
}

function StatusDonut({ byStatus }) {
  const total = byStatus.reduce((n, row) => n + row.total, 0);
  let cursor = 0;
  const segments = byStatus.map((row) => {
    const start = total ? (cursor / total) * 360 : 0;
    cursor += row.total;
    const end = total ? (cursor / total) * 360 : 0;
    return `${STATUS_COLORS[row.status] ?? '#cbd5e1'} ${start}deg ${end}deg`;
  });
  return (
    <div className={`${cardCls} p-5 sm:p-6`}>
      <h3 className="text-sm font-extrabold text-slate-900">Transaksi per Status</h3>
      <p className="text-xs text-slate-500 mb-5">{total} transaksi tercatat</p>
      <div className="flex items-center gap-5">
        <div
          className="w-32 h-32 rounded-full flex-shrink-0 relative"
          style={{ background: total ? `conic-gradient(${segments.join(', ')})` : '#e2e8f0' }}
          role="img"
          aria-label={byStatus.map((r) => `${statusMeta(r.status).label}: ${r.total}`).join(', ')}
        >
          <div className="absolute inset-4 bg-white rounded-full flex flex-col items-center justify-center">
            <span className="text-xl font-extrabold text-slate-900">{total}</span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Transaksi</span>
          </div>
        </div>
        <ul className="space-y-2 text-xs min-w-0">
          {byStatus.map((row) => (
            <li key={row.status} className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: STATUS_COLORS[row.status] ?? '#cbd5e1' }} />
              <span className="text-slate-600 truncate">{statusMeta(row.status).label}</span>
              <b className="ml-auto text-slate-900">{row.total}</b>
            </li>
          ))}
          {byStatus.length === 0 && <li className="text-slate-500">Belum ada transaksi.</li>}
        </ul>
      </div>
    </div>
  );
}

export default function DashboardSection({ onNavigate }) {
  const { data, loading, error, reload } = useApi('/api/admin/dashboard');

  return (
    <State loading={loading} error={error} reload={reload}>
      {data && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard icon={CircleDollarSign} label="Total Pendapatan" value={formatRupiah(data.totals.revenue)}
              hint={`${formatRupiah(data.totals.paidRevenue)} lunas terverifikasi`} accent="bg-emerald-50 text-emerald-700" />
            <StatCard icon={CalendarClock} label="Total Transaksi" value={data.totals.bookings}
              hint={`${data.totals.pendingBookings} menunggu konfirmasi · ${data.totals.ongoingRentals} berjalan`} />
            <StatCard icon={CarFront} label="Unit Mobil Tersedia" value={`${data.totals.availableCars} / ${data.totals.cars}`}
              hint={`${data.totals.carModels} model mobil aktif`} accent="bg-[#173c35]/10 text-[#173c35]" />
            <StatCard icon={Users} label="Total Pengguna" value={data.totals.users}
              hint={`${data.totals.clients} client/user · ${data.totals.admins} admin`} accent="bg-blue-50 text-blue-700" />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
            <div className="xl:col-span-3"><MonthlyChart monthly={data.monthlyStatistics} /></div>
            <div className="xl:col-span-2"><StatusDonut byStatus={data.bookingsByStatus} /></div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
            <div className={`${cardCls} p-5 sm:p-6 xl:col-span-3`}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <History className="w-4 h-4 text-emerald-600" /> Aktivitas Terbaru
                </h3>
                <button type="button" onClick={() => onNavigate('transaksi')}
                  className="text-xs font-bold text-emerald-700 hover:text-emerald-900">Lihat transaksi</button>
              </div>
              <ul className="divide-y divide-slate-100">
                {data.recentActivity.map((item) => (
                  <li key={`${item.kind}-${item.ref_id}`} className="py-3 flex items-center gap-3 text-xs">
                    <span className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 font-extrabold flex items-center justify-center flex-shrink-0">
                      {initials(item.title)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-800 truncate">
                        {item.kind === 'booking' ? `Pemesanan oleh ${item.title}` : `Pengguna baru: ${item.title}`}
                      </p>
                      <p className="text-slate-500 truncate">{item.detail} · {formatDateTime(item.created_at)}</p>
                    </div>
                    {item.amount != null && <span className="font-extrabold text-slate-900 whitespace-nowrap">{formatRupiah(item.amount)}</span>}
                    <Badge cls={item.kind === 'booking' ? statusMeta(item.badge).cls : roleMeta(item.badge).cls}>
                      {item.kind === 'booking' ? statusMeta(item.badge).label : roleMeta(item.badge).label}
                    </Badge>
                  </li>
                ))}
                {data.recentActivity.length === 0 && <li className="py-6 text-sm text-slate-500">Belum ada aktivitas.</li>}
              </ul>
            </div>

            <div className={`${cardCls} p-5 sm:p-6 xl:col-span-2`}>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 mb-4">
                <Wallet className="w-4 h-4 text-emerald-600" /> Ringkasan Pembayaran
              </h3>
              <ul className="space-y-3">
                {data.paymentsByStatus.map((row) => (
                  <li key={`${row.payment_status}-${row.payment_verified}`} className="flex items-center gap-3 text-xs">
                    <Badge cls={paymentMeta(row.payment_status).cls}>{row.payment_status === 'paid' && row.payment_verified === false ? 'Lunas (belum terverifikasi)' : paymentMeta(row.payment_status).label}</Badge>
                    <span className="text-slate-500">{row.total} transaksi</span>
                    <b className="ml-auto text-slate-900">{formatRupiah(row.revenue)}</b>
                  </li>
                ))}
                {data.paymentsByStatus.length === 0 && <li className="text-sm text-slate-500">Belum ada pembayaran.</li>}
              </ul>
              <div className="mt-5 rounded-2xl bg-[#f4f5ef] border border-emerald-100 p-4 text-xs space-y-2">
                <p className="flex items-center gap-2 text-slate-600">
                  <Clock3 className="w-4 h-4 text-amber-500" />
                  <span><b className="text-slate-900">{data.totals.pendingBookings}</b> transaksi menunggu konfirmasi</span>
                </p>
                <p className="flex items-center gap-2 text-slate-600">
                  <Banknote className="w-4 h-4 text-emerald-600" />
                  <span><b className="text-slate-900">{data.totals.ongoingRentals}</b> rental sedang berjalan</span>
                </p>
                <p className="flex items-center gap-2 text-slate-600">
                  <Users className="w-4 h-4 text-red-500" />
                  <span><b className="text-slate-900">{data.totals.suspendedUsers}</b> akun dinonaktifkan</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </State>
  );
}
