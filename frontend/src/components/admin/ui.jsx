import { Loader2 } from 'lucide-react';
import { cardCls, primaryBtnCls } from './shared';

export function State({ loading, error, reload, children }) {
  if (loading) {
    return (
      <p className="py-16 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-600" /> Memuat data…
      </p>
    );
  }
  if (error) {
    return (
      <div role="alert" className={`${cardCls} py-10 px-6 text-center space-y-3`}>
        <p className="text-sm font-semibold text-red-600">{error.message}</p>
        {reload && (
          <button type="button" onClick={reload} className={primaryBtnCls}>
            Coba Lagi
          </button>
        )}
      </div>
    );
  }
  return children;
}

export function Pager({ meta, page, setPage }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-3 pt-4 text-xs">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => setPage(page - 1)}
        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-bold disabled:opacity-40"
      >
        Sebelumnya
      </button>
      <span className="text-slate-500">
        Halaman {page} / {meta.totalPages} · {meta.total} data
      </span>
      <button
        type="button"
        disabled={page >= meta.totalPages}
        onClick={() => setPage(page + 1)}
        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-bold disabled:opacity-40"
      >
        Berikutnya
      </button>
    </div>
  );
}

export function Badge({ cls, children }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${cls}`}>
      {children}
    </span>
  );
}

