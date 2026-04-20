import { z } from 'zod';

export const CreateClientDto = z.object({
  businessName: z.string().min(2, 'La razón social debe tener al menos 2 caracteres'),
  nit: z.string().min(1, 'El NIT es requerido'),
  address: z.string().optional(),
  sector: z.string().optional(),
  contactPerson: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email('Correo electrónico inválido').optional(),
});

export const UpdateClientDto = z.object({
  businessName: z.string().min(2, 'La razón social debe tener al menos 2 caracteres').optional(),
  nit: z.string().min(1, 'El NIT es requerido').optional(),
  address: z.string().optional(),
  sector: z.string().optional(),
  contactPerson: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email('Correo electrónico inválido').optional(),
});

export const ClientQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().max(255).optional(),
});

export type CreateClientInput = z.infer<typeof CreateClientDto>;
export type UpdateClientInput = z.infer<typeof UpdateClientDto>;
export type ClientQueryInput = z.infer<typeof ClientQueryDto>;
