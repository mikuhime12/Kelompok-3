import { resolveApiBaseUrl } from './apiConfig';

const { baseUrl: API_BASE_URL, configError: API_CONFIG_ERROR } = resolveApiBaseUrl({
  viteApiUrl: import.meta.env.VITE_API_URL,
  isProd: import.meta.env.PROD,
});
if (API_CONFIG_ERROR) console.error(`[Rent-Go] ${API_CONFIG_ERROR}`);

export function apiUrl(path) {
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

// Send the backend session cookie with every API request from the website.
export function apiFetch(path, options = {}) {
  if (API_CONFIG_ERROR) {
    return Promise.reject(new ApiError(API_CONFIG_ERROR, { code: 'API_CONFIG' }));
  }
  return fetch(apiUrl(path), {
    ...options,
    credentials: 'include',
  });
}

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'ERROR', details = null, network = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.network = network;
  }
}

/**
 * fetch + parse JSON + lempar ApiError dengan pesan yang ramah.
 * Mengembalikan body JSON (biasanya { data, meta }) atau null untuk 204.
 */
export async function apiJson(path, { json, headers, ...options } = {}) {
  let response;
  try {
    response = await apiFetch(path, {
      ...options,
      headers: {
        ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
    });
  } catch (error) {
    if (error?.name === 'AbortError' || error instanceof ApiError) throw error;
    throw new ApiError(
      'Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.',
      { network: true },
    );
  }

  if (response.status === 204) return null;

  let body = null;
  try {
    body = await response.json();
  } catch {
    // body kosong / bukan JSON
  }

  if (!response.ok) {
    const message =
      body?.error?.message ||
      body?.message ||
      (response.status >= 500
        ? 'Server sedang bermasalah. Silakan coba beberapa saat lagi.'
        : `Permintaan gagal (${response.status}).`);
    throw new ApiError(message, {
      status: response.status,
      code: body?.error?.code,
      details: body?.error?.details ?? null,
    });
  }
  return body;
}
