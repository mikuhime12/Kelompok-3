import { Component } from 'react';
import { captureException } from '../lib/sentry.js';

/** Penangkap error render: tampilkan pemulihan, bukan halaman kosong. */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[Rent-Go] Error render:', error, info?.componentStack);
    captureException(error, {
      tags: { source: 'ErrorBoundary' },
      extra: { componentStack: info?.componentStack?.slice(0, 2000) },
    });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="min-h-screen grid place-items-center p-6 bg-[#f4f5ef] text-slate-800">
        <div className="max-w-md text-center space-y-4" role="alert">
          <h1 className="text-xl font-extrabold text-slate-900">Terjadi kesalahan tampilan</h1>
          <p className="text-sm text-slate-500">
            Halaman gagal ditampilkan. Muat ulang halaman; bila masih terjadi,
            kembali ke beranda dan coba lagi beberapa saat.
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="bg-[#173c35] hover:bg-[#20564b] text-white text-xs font-bold px-4 py-2.5 rounded-xl transition"
            >
              Muat Ulang
            </button>
            <a
              href="/"
              className="border border-slate-300 text-slate-700 text-xs font-bold px-4 py-2.5 rounded-xl transition hover:border-emerald-400"
            >
              Ke Beranda
            </a>
          </div>
        </div>
      </main>
    );
  }
}
