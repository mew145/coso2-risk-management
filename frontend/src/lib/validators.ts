import { z } from 'zod';

// Helper: email con trim + lowercase (consistente con backend, evita duplicados case)
export const emailField = (msg = 'Correo electrónico inválido') =>
  z.string().trim().toLowerCase().email(msg).max(254);

// NIT Bolivia: 7-12 dígitos numéricos
export const nitField = z
  .string()
  .trim()
  .regex(/^\d{7,12}$/, 'NIT debe contener 7 a 12 dígitos numéricos');

// Teléfono Bolivia/internacional
export const phoneField = z
  .string()
  .trim()
  .max(20)
  .regex(/^[\d\s+\-()]+$/, 'Teléfono inválido');

export const loginSchema = z.object({
  email: emailField(),
  password: z.string().min(1, 'La contraseña es requerida').max(128),
});

export const passwordSchema = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .regex(/[A-Z]/, 'Debe contener al menos una mayúscula')
  .regex(/[a-z]/, 'Debe contener al menos una minúscula')
  .regex(/[0-9]/, 'Debe contener al menos un número')
  .regex(/[^A-Za-z0-9]/, 'Debe contener al menos un carácter especial');

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

export const profileSchema = z.object({
  fullName: z.string().min(2, 'El nombre debe tener al menos 2 caracteres'),
  avatarUrl: z.string().url('URL de avatar inválida').or(z.literal('')).optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'La contraseña actual es requerida'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    message: 'La nueva contraseña debe ser diferente a la actual',
    path: ['newPassword'],
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

export const setPasswordSchema = z
  .object({
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type SetPasswordInput = z.infer<typeof setPasswordSchema>;
