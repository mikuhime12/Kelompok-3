import { describe, it, expect } from 'vitest';
import { validateEmail, validatePassword, validateRegisterForm } from './validators';

describe('Unit Test Validasi Form Autentikasi Rent-Go', () => {
  it('TC-01: menerima email dengan format standar yang valid', () => {
    expect(validateEmail('user@rentgo.id')).toBeNull();
  });

  it('TC-02: menolak email tanpa karakter @ atau domain tidak valid', () => {
    expect(validateEmail('userrentgo.id')).toBe('Format alamat email tidak valid.');
  });

  it('TC-03: menolak input email yang hanya berisi spasi kosong', () => {
    expect(validateEmail('   ')).toBe('Alamat email wajib diisi.');
  });

  it('TC-04: [Boundary] menolak password dengan panjang 7 karakter', () => {
    expect(validatePassword('Pass123')).toBe('Kata sandi minimal terdiri dari 8 karakter.');
  });

  it('TC-05: [Boundary] menerima password tepat pada batas 8 karakter', () => {
    expect(validatePassword('Pass1234')).toBeNull();
  });

  it('TC-06: menerima objek form registrasi yang seluruh field-nya valid', () => {
    const result = validateRegisterForm({
      name: 'Arya Fendy',
      email: 'arya@rentgo.id',
      password: 'Aman1234'
    });
    expect(result).toEqual({ isValid: true, errors: {} });
  });
});
