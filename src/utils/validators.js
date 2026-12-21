export function validateEmail(email) {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !email.trim()) return 'Alamat email wajib diisi.';
  if (!regex.test(email.trim())) return 'Format alamat email tidak valid.';
  return null;
}

export function validatePassword(password) {
  if (!password) return 'Kata sandi wajib diisi.';
  if (password.length < 8) return 'Kata sandi minimal terdiri dari 8 karakter.';
  return null;
}

export function validateRegisterForm({ name, email, password }) {
  const errors = {};
  if (!name || name.trim().length < 3) {
    errors.name = 'Nama lengkap minimal 3 karakter.';
  }
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  const passwordError = validatePassword(password);
  if (passwordError) errors.password = passwordError;
  return { isValid: Object.keys(errors).length === 0, errors };
}
