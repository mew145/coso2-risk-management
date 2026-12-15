import { z } from 'zod';
import { emailField } from '../../shared/utils/zodHelpers.js';

export const CreateUserDto = z.object({
  fullName: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(200),
  email: emailField(),
  role: z.enum(['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'], {
    error: 'Rol inválido',
  }),
  isActive: z.boolean().default(true),
  password: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres')
    .max(128)
    .regex(/[A-Z]/, 'Debe contener al menos una letra mayúscula')
    .regex(/[a-z]/, 'Debe contener al menos una letra minúscula')
    .regex(/[0-9]/, 'Debe contener al menos un número')
    .regex(/[^A-Za-z0-9]/, 'Debe contener al menos un carácter especial')
    .optional(),
  useOAuth: z.boolean().default(false),
});

export const UpdateUserDto = z.object({
  fullName: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(200).optional(),
  email: emailField().optional(),
  role: z.enum(['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR']).optional(),
  isActive: z.boolean().optional(),
});

export const UpdateProfileDto = z.object({
  fullName: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(200).optional(),
  avatarUrl: z
    .string()
    .max(2048)
    .refine(
      (v) => v === '' || /^https?:\/\//.test(v) || v.startsWith('/uploads/'),
      'URL de avatar inválida',
    )
    .nullable()
    .optional(),
});

export const UpdateRoleDto = z.object({
  role: z.enum(['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'], {
    error: 'Rol inválido',
  }),
});

export const UserQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  role: z.enum(['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR']).optional(),
  isActive: z
    .string()
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().max(255).optional(),
});

const ROLE_VALUES = ['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'] as const;

/**
 * GET /users/assignable — `role` acepta repetido (?role=A&role=B) o lista
 * separada por comas (?role=A,B). Se normaliza a array sin duplicados.
 */
export const AssignableUsersQueryDto = z.object({
  role: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      const parts = (Array.isArray(v) ? v : [v])
        .flatMap((x) => x.split(','))
        .map((x) => x.trim().toUpperCase())
        .filter((x) => x.length > 0);
      return parts.length > 0 ? Array.from(new Set(parts)) : undefined;
    })
    .pipe(z.array(z.enum(ROLE_VALUES, { error: 'Rol inválido' })).max(5).optional()),
});

export type CreateUserInput = z.infer<typeof CreateUserDto>;
export type UpdateUserInput = z.infer<typeof UpdateUserDto>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileDto>;
export type UpdateRoleInput = z.infer<typeof UpdateRoleDto>;
export type UserQueryInput = z.infer<typeof UserQueryDto>;
export type AssignableUsersQueryInput = z.infer<typeof AssignableUsersQueryDto>;
