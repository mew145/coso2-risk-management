import { z } from 'zod';
import { emailField } from '../../shared/utils/zodHelpers.js';

// NIT Bolivia: 7-12 dígitos numéricos (validación dígito verificador es opcional)
const nitField = z.string().trim().regex(/^\d{7,12}$/, 'NIT debe contener 7-12 dígitos numéricos');

// Teléfono Bolivia/internacional: dígitos, espacios, +, -, paréntesis
const phoneField = z.string().trim().max(20).regex(/^[\d\s+\-()]+$/, 'Teléfono inválido').optional();

export const CreateClientDto = z.object({
  businessName: z.string().trim().min(2, 'La razón social debe tener al menos 2 caracteres').max(200),
  nit: nitField,
  address: z.string().trim().max(500).optional(),
  sector: z.string().trim().max(100).optional(),
  contactPerson: z.string().trim().max(200).optional(),
  phone: phoneField,
  email: emailField().optional(),
});

export const UpdateClientDto = z.object({
  businessName: z.string().trim().min(2, 'La razón social debe tener al menos 2 caracteres').max(200).optional(),
  nit: nitField.optional(),
  address: z.string().trim().max(500).optional(),
  sector: z.string().trim().max(100).optional(),
  contactPerson: z.string().trim().max(200).optional(),
  phone: phoneField,
  email: emailField().optional(),
});

export const ClientQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).optional(),
});

export type CreateClientInput = z.infer<typeof CreateClientDto>;
export type UpdateClientInput = z.infer<typeof UpdateClientDto>;
export type ClientQueryInput = z.infer<typeof ClientQueryDto>;
