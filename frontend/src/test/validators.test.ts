import {
  changePasswordSchema,
  loginSchema,
  nitField,
  passwordSchema,
  setPasswordSchema,
} from '@lib/validators';
import { describe, expect, it } from 'vitest';

describe('passwordSchema', () => {
  it('acepta una contraseña fuerte', () => {
    expect(passwordSchema.safeParse('Abcdef1!').success).toBe(true);
  });

  it.each([
    ['corta', 'Ab1!'],
    ['sin mayúscula', 'abcdef1!'],
    ['sin minúscula', 'ABCDEF1!'],
    ['sin número', 'Abcdefg!'],
    ['sin especial', 'Abcdef12'],
  ])('rechaza contraseña %s', (_label, pwd) => {
    expect(passwordSchema.safeParse(pwd).success).toBe(false);
  });
});

describe('setPasswordSchema', () => {
  it('acepta cuando coinciden', () => {
    const r = setPasswordSchema.safeParse({ newPassword: 'Abcdef1!', confirmPassword: 'Abcdef1!' });
    expect(r.success).toBe(true);
  });

  it('rechaza cuando no coinciden', () => {
    const r = setPasswordSchema.safeParse({ newPassword: 'Abcdef1!', confirmPassword: 'Otra2@xx' });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.some((i) => i.path.includes('confirmPassword'))).toBe(true);
    }
  });
});

describe('changePasswordSchema', () => {
  it('rechaza si la nueva es igual a la actual', () => {
    const r = changePasswordSchema.safeParse({
      currentPassword: 'Abcdef1!',
      newPassword: 'Abcdef1!',
      confirmPassword: 'Abcdef1!',
    });
    expect(r.success).toBe(false);
  });

  it('acepta cambio válido', () => {
    const r = changePasswordSchema.safeParse({
      currentPassword: 'Vieja1!x',
      newPassword: 'Nueva2!y',
      confirmPassword: 'Nueva2!y',
    });
    expect(r.success).toBe(true);
  });
});

describe('loginSchema', () => {
  it('normaliza email a minúsculas y trim', () => {
    const r = loginSchema.safeParse({ email: '  USER@Mail.CO  ', password: 'x' });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.email).toBe('user@mail.co');
  });
});

describe('nitField', () => {
  it('acepta 7-12 dígitos', () => {
    expect(nitField.safeParse('1234567').success).toBe(true);
    expect(nitField.safeParse('123456789012').success).toBe(true);
  });
  it('rechaza no-numérico o fuera de rango', () => {
    expect(nitField.safeParse('12a4567').success).toBe(false);
    expect(nitField.safeParse('123').success).toBe(false);
  });
});
