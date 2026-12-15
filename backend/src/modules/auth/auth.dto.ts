import { z } from 'zod';
import { emailField } from '../../shared/utils/zodHelpers.js';

export const LoginDto = z.object({
  email: emailField(),
  password: z.string().min(1, 'La contraseña es requerida').max(128),
  totpCode: z.string().length(6).regex(/^\d{6}$/).optional(),
});

export const RefreshTokenDto = z.object({
  refreshToken: z.string().min(1, 'El refresh token es requerido').max(512),
});

export const ResetPasswordRequestDto = z.object({
  email: emailField(),
});

export const ResetPasswordDto = z.object({
  token: z.string().min(1, 'El token es requerido'),
  newPassword: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres')
    .regex(/[A-Z]/, 'Debe contener al menos una letra mayúscula')
    .regex(/[a-z]/, 'Debe contener al menos una letra minúscula')
    .regex(/[0-9]/, 'Debe contener al menos un número')
    .regex(/[^A-Za-z0-9]/, 'Debe contener al menos un carácter especial'),
});

export const ChangePasswordDto = z.object({
  currentPassword: z.string().min(1, 'La contraseña actual es requerida'),
  newPassword: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres')
    .regex(/[A-Z]/, 'Debe contener al menos una letra mayúscula')
    .regex(/[a-z]/, 'Debe contener al menos una letra minúscula')
    .regex(/[0-9]/, 'Debe contener al menos un número')
    .regex(/[^A-Za-z0-9]/, 'Debe contener al menos un carácter especial'),
});

const strongPassword = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .regex(/[A-Z]/, 'Debe contener al menos una letra mayúscula')
  .regex(/[a-z]/, 'Debe contener al menos una letra minúscula')
  .regex(/[0-9]/, 'Debe contener al menos un número')
  .regex(/[^A-Za-z0-9]/, 'Debe contener al menos un carácter especial');

export const TotpVerifyDto = z.object({
  code: z.string().length(6, 'El código TOTP debe tener 6 dígitos').regex(/^\d{6}$/),
});

export const InviteUserDto = z.object({
  email: emailField(),
  fullName: z.string().trim().min(2, 'El nombre completo es requerido').max(200),
  role: z.enum(['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR']).default('AUDITOR'),
});

export const AcceptInviteDto = z.object({
  token: z.string().min(1, 'El token es requerido'),
  newPassword: strongPassword,
});

export const VerifyEmailDto = z.object({
  token: z.string().min(1, 'El token es requerido'),
});

// Establecer contraseña por primera vez (cuentas OAuth, sin contraseña actual)
export const SetPasswordDto = z.object({
  newPassword: strongPassword,
});

export type LoginInput = z.infer<typeof LoginDto>;
export type RefreshTokenInput = z.infer<typeof RefreshTokenDto>;
export type ResetPasswordRequestInput = z.infer<typeof ResetPasswordRequestDto>;
export type ResetPasswordInput = z.infer<typeof ResetPasswordDto>;
export type ChangePasswordInput = z.infer<typeof ChangePasswordDto>;
export type SetPasswordInput = z.infer<typeof SetPasswordDto>;
export type TotpVerifyInput = z.infer<typeof TotpVerifyDto>;
export type InviteUserInput = z.infer<typeof InviteUserDto>;
export type AcceptInviteInput = z.infer<typeof AcceptInviteDto>;
export type VerifyEmailInput = z.infer<typeof VerifyEmailDto>;
