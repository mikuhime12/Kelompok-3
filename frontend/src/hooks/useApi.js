import { useCallback, useEffect, useState } from 'react';
import { apiJson } from '../lib/api';

/**
 * GET data dari API. `path` = null berarti tidak ada permintaan.
 * Mengembalikan { data, meta, error, loading, reload }.
 * State loading diturunkan dari kunci permintaan sehingga tidak ada setState sinkron di effect.
 */
export function useApi(path) {
  const [token, setToken] = useState(0);
  const [result, setResult] = useState({ key: null, body: null, error: null });
  const key = path ? `${path}#${token}` : null;

  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    const requestKey = `${path}#${token}`;
    apiJson(path, { signal: controller.signal })
      .then((body) => setResult({ key: requestKey, body, error: null }))
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setResult({ key: requestKey, body: null, error });
      });
    return () => controller.abort();
  }, [path, token]);

  const reload = useCallback(() => setToken((value) => value + 1), []);
  const current = key !== null && result.key === key;

  return {
    data: current ? result.body?.data ?? null : null,
    meta: current ? result.body?.meta ?? null : null,
    error: current ? result.error : null,
    loading: key !== null && !current,
    reload,
  };
}

export function useDebounced(value, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
