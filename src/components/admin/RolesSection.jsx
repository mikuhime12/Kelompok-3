import { Fragment, useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { apiJson } from '../../lib/api';
import { useApi } from '../../hooks/useApi';
import { cardCls, primaryBtnCls, roleMeta } from './shared';
import { Badge, State } from './ui';

const ROLE_ORDER = ['admin', 'perental', 'client'];
const ROLE_HINT = {
  admin: 'Akses penuh, selalu semua izin (tidak dapat dikurangi).',
  perental: 'Pengelola armada/transaksi dengan akses terbatas.',
  client: 'Pelanggan; umumnya tanpa akses halaman admin.',
};

export default function RolesSection({ onSaved }) {
  const { data, loading, error, reload } = useApi('/api/admin/roles');
  const [draft, setDraft] = useState(null); // { role: Set<key> } setelah diubah
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const matrix = draft ?? (data
    ? Object.fromEntries(ROLE_ORDER.map((role) => [role, new Set(data.roles[role] ?? [])]))
    : null);

  const toggle = (role, key) => {
    if (role === 'admin' || !matrix) return;
    const next = Object.fromEntries(ROLE_ORDER.map((r) => [r, new Set(matrix[r])]));
    if (next[role].has(key)) next[role].delete(key);
    else next[role].add(key);
    setDraft(next);
    setMessage(null);
  };

  const save = async () => {
    if (!matrix) return;
    setBusy(true);
    setMessage(null);
    try {
      await apiJson('/api/admin/roles', {
        method: 'PUT',
        json: {
          roles: {
            perental: [...matrix.perental],
            client: [...matrix.client],
          },
        },
      });
      setDraft(null);
      setMessage({ ok: true, text: 'Izin tersimpan dan langsung berlaku untuk semua pengguna.' });
      reload();
      onSaved?.();
    } catch (err) {
      setMessage({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const groups = data
    ? [...new Set(data.permissions.map((p) => p.group))].map((group) => [
        group,
        data.permissions.filter((p) => p.group === group),
      ])
    : [];

  return (
    <State loading={loading} error={error} reload={reload}>
      {data && matrix && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {ROLE_ORDER.map((role) => (
              <div key={role} className={`${cardCls} p-5`}>
                <div className="flex items-center justify-between gap-2">
                  <Badge cls={roleMeta(role).cls}>{roleMeta(role).label}</Badge>
                  <span className="text-xs font-bold text-slate-500">{matrix[role].size} izin</span>
                </div>
                <p className="mt-2 text-xs text-slate-500">{ROLE_HINT[role]}</p>
              </div>
            ))}
          </div>

          <div className={`${cardCls} overflow-hidden`}>
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-purple-600" />
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Matriks Izin</h3>
                <p className="text-xs text-slate-500">
                  Centang bagian yang boleh dilihat/diubah tiap role. Menu halaman admin mengikuti izin ini.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead>
                  <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                    <th className="px-5 sm:px-6 py-3">Bagian / Izin</th>
                    {ROLE_ORDER.map((role) => (
                      <th key={role} className="px-3 py-3 text-center w-28">{roleMeta(role).label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {groups.map(([group, permissions]) => (
                    <Fragment key={group}>
                      <tr className="bg-[#faf9fe]">
                        <td colSpan={4} className="px-5 sm:px-6 py-2 text-[10px] font-extrabold uppercase tracking-wider text-purple-700">
                          {group}
                        </td>
                      </tr>
                      {permissions.map((permission) => (
                        <tr key={permission.key} className="border-b border-slate-50 hover:bg-[#faf9fe]">
                          <td className="px-5 sm:px-6 py-3">
                            <span className="font-semibold text-slate-700">{permission.label}</span>
                            <span className="block text-[11px] text-slate-400">{permission.key}</span>
                          </td>
                          {ROLE_ORDER.map((role) => (
                            <td key={role} className="px-3 py-3 text-center">
                              <input
                                type="checkbox"
                                checked={matrix[role].has(permission.key)}
                                disabled={role === 'admin'}
                                onChange={() => toggle(role, permission.key)}
                                aria-label={`${permission.label} untuk ${roleMeta(role).label}`}
                                className="w-4 h-4 accent-purple-600 disabled:opacity-60"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 sm:px-6 py-4 flex flex-wrap items-center gap-3 border-t border-slate-100">
              <button type="button" onClick={save} disabled={busy || !draft} className={primaryBtnCls}>
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Simpan Izin
              </button>
              {draft && !busy && (
                <button type="button" onClick={() => setDraft(null)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800">
                  Batalkan perubahan
                </button>
              )}
              {message && (
                <p role="status" className={`text-xs font-semibold inline-flex items-center gap-1.5 ${message.ok ? 'text-emerald-700' : 'text-red-600'}`}>
                  {message.ok && <CheckCircle2 className="w-4 h-4" />} {message.text}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </State>
  );
}
