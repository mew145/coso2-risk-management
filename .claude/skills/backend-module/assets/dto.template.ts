// Placeholders:
//   __Resource__       PascalCase singular   (Risk)
//   __resource__       camelCase singular    (risk)
//
// CUSTOMIZE: replace example fields below with the real ones from the interview.
// Enums must be imported from '../../generated/prisma/client.js' (NEVER '@prisma/client').

import { z } from 'zod';
// CUSTOMIZE: import enums actually used, e.g.:
// import { RiskLevel } from '../../generated/prisma/client.js';

export const Create__Resource__Dto = z.object({
  // CUSTOMIZE: required fields for create
  name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(255),
  // example optional:
  // description: z.string().max(1000).optional(),
  // example uuid FK:
  // componentId: z.string().uuid('componentId debe ser un UUID válido'),
  // example enum:
  // level: z.nativeEnum(RiskLevel),
});

export const Update__Resource__Dto = z.object({
  // CUSTOMIZE: same fields as create but each .optional() — partial update
  name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(255).optional(),
});

export const __Resource__QueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().max(255).optional(),
  // CUSTOMIZE: add filterable fields, e.g.:
  // status: z.nativeEnum(SomeEnum).optional(),
  // componentId: z.string().uuid().optional(),
});

export type Create__Resource__Input = z.infer<typeof Create__Resource__Dto>;
export type Update__Resource__Input = z.infer<typeof Update__Resource__Dto>;
export type __Resource__QueryInput = z.infer<typeof __Resource__QueryDto>;
