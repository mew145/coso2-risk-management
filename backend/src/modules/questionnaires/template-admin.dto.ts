import { z } from 'zod';

// ── Template ──
export const CreateTemplateDto = z.object({
  name: z.string().trim().min(3, 'El nombre debe tener al menos 3 caracteres').max(200),
  formCode: z.string().trim().min(2, 'Código requerido').max(40),
  description: z.string().trim().max(1000).optional(),
});
export const UpdateTemplateDto = z.object({
  name: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(1000).optional(),
  isActive: z.boolean().optional(),
});

// ── Component ──
export const CreateComponentDto = z.object({
  name: z.string().trim().min(2).max(200),
  orderIndex: z.number().int().min(0).optional(),
});
export const UpdateComponentDto = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  orderIndex: z.number().int().min(0).optional(),
});

// ── Factor (árbol self-ref) ──
export const CreateFactorDto = z.object({
  name: z.string().trim().min(2).max(300),
  code: z.string().trim().max(40).optional(),
  optimalScore: z.number().min(0).max(5).default(5),
  influence: z.number().min(0).max(1).default(0),
  parentId: z.string().uuid().optional(),
  orderIndex: z.number().int().min(0).optional(),
});
export const UpdateFactorDto = z.object({
  name: z.string().trim().min(2).max(300).optional(),
  code: z.string().trim().max(40).optional(),
  optimalScore: z.number().min(0).max(5).optional(),
  influence: z.number().min(0).max(1).optional(),
  orderIndex: z.number().int().min(0).optional(),
});

// ── MainQuestion ──
export const CreateQuestionDto = z.object({
  text: z.string().trim().min(3).max(2000),
  orderIndex: z.number().int().min(0).optional(),
});
export const UpdateQuestionDto = z.object({
  text: z.string().trim().min(3).max(2000).optional(),
  orderIndex: z.number().int().min(0).optional(),
});

// ── SubQuestion ──
export const CreateSubQuestionDto = z.object({
  text: z.string().trim().min(2).max(2000),
  orderIndex: z.number().int().min(0).optional(),
});
export const UpdateSubQuestionDto = z.object({
  text: z.string().trim().min(2).max(2000).optional(),
  orderIndex: z.number().int().min(0).optional(),
});

export type CreateTemplateInput = z.infer<typeof CreateTemplateDto>;
export type UpdateTemplateInput = z.infer<typeof UpdateTemplateDto>;
export type CreateComponentInput = z.infer<typeof CreateComponentDto>;
export type UpdateComponentInput = z.infer<typeof UpdateComponentDto>;
export type CreateFactorInput = z.infer<typeof CreateFactorDto>;
export type UpdateFactorInput = z.infer<typeof UpdateFactorDto>;
export type CreateQuestionInput = z.infer<typeof CreateQuestionDto>;
export type UpdateQuestionInput = z.infer<typeof UpdateQuestionDto>;
export type CreateSubQuestionInput = z.infer<typeof CreateSubQuestionDto>;
export type UpdateSubQuestionInput = z.infer<typeof UpdateSubQuestionDto>;
