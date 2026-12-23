// Validasi formulir auth selaras backend/routes/auth.js:
// nama & email maks 100 karakter (trim), email format sederhana,
// password baru 8 karakter s.d. 72 byte UTF-8 (batas bcrypt).
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password minimal 8 karakter.';
  }
  if (new TextEncoder().encode(password).length > 72) {
    return 'Password maksimal 72 byte.';
  }
  return '';
}

/** Mengembalikan { field: pesan } kosong bila valid. */
export function validateAuthForm(mode, { name = '', email = '', password = '', confirmPassword = '' } = {}) {
  const errors = {};
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (mode === 'register') {
    if (!cleanName) errors.name = 'Nama wajib diisi.';
    else if (cleanName.length > 100) errors.name = 'Nama maksimal 100 karakter.';
  }
  if (mode !== 'reset') {
    if (!cleanEmail) errors.email = 'Email wajib diisi.';
    else if (cleanEmail.length > 100) errors.email = 'Email maksimal 100 karakter.';
    // Login menerima username bawaan "admin" selain email.
    else if (!(mode === 'login' && cleanEmail === 'admin') && !EMAIL_RE.test(cleanEmail)) {
      errors.email = 'Format email tidak valid.';
    }
  }
  if (mode !== 'forgot') {
    if (!password) errors.password = 'Password wajib diisi.';
    else if (mode !== 'login') {
      const problem = passwordProblem(password);
      if (problem) errors.password = problem;
    }
  }
  if (mode === 'reset' && password !== confirmPassword) {
    errors.confirmPassword = 'Konfirmasi password baru tidak sama.';
  }
  return errors;
}

/** URL foto kendaraan wajib HTTPS (hindari mixed content); kosong boleh. */
export function httpsUrlProblem(value, label = 'URL foto') {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!clean) return '';
  try {
    return new URL(clean).protocol === 'https:' ? '' : `${label} wajib diawali https://.`;
  } catch {
    return `${label} tidak valid.`;
  }
}
