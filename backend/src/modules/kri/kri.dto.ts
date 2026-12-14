import { z } from 'zod';

const KRIStatusEnum = z.enum(['GREEN', 'YELLOW', 'RED']);
const KRIFrequencyEnum = z.enum(['DIARIA', 'SEMANAL', 'MENSUAL', 'TRIMESTRAL', 'ANUAL']);

export const CreateKRIDto = z
  .object({
    projectId: z.string().uuid('ID de proyecto inválido'),
    componentId: z.string().uuid('ID de componente inválido'),
    name: z.string().min(1, 'El nombre es requerido').max(200),
    description: z.string().max(1000).optional(),
    formula: z.string().min(1, 'La fórmula es requerida').max(500),
    unit: z.string().max(50).optional(),
    // Ciclo COSO — KRI puede monitorear un riesgo concreto (opcional)
    riskId: z.string().uuid().optional(),
    frequency: KRIFrequencyEnum.optional(),
    greenMax: z.coerce.number(),
    yellowMax: z.coerce.number(),
  })
  .refine((d) => d.greenMax < d.yellowMax, {
    message: 'greenMax debe ser menor que yellowMax',
    path: ['greenMax'],
  });

export const UpdateKRIDto = z
  .object({
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(1000).nullable().optional(),
    formula: z.string().min(1).max(500).optional(),
    unit: z.string().max(50).nullable().optional(),
    componentId: z.string().uuid().optional(),
    riskId: z.string().uuid().nullable().optional(),
    frequency: KRIFrequencyEnum.optional(),
    greenMax: z.coerce.number().optional(),
    yellowMax: z.coerce.number().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (d) =>
      d.greenMax === undefined || d.yellowMax === undefined || d.greenMax < d.yellowMax,
    { message: 'greenMax debe ser menor que yellowMax', path: ['greenMax'] },
  );

export const KRIQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().max(255).optional(),
  projectId: z.string().uuid().optional(),
  componentId: z.string().uuid().optional(),
  status: KRIStatusEnum.optional(),
  isActive: z.coerce.boolean().optional(),
});

export const RecordMeasurementDto = z.object({
  value: z.coerce.number(),
  calculatedAt: z.coerce.date().optional(),
});

export const HistoryQueryDto = z
  .object({
    from: z.coerce.date({ error: 'Fecha "desde" inválida' }).optional(),
    to: z.coerce.date({ error: 'Fecha "hasta" inválida' }).optional(),
    limit: z.coerce.number().int().min(1).max(500, 'El límite máximo es 500').default(100),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: 'La fecha "desde" debe ser anterior o igual a "hasta"',
    path: ['from'],
  });

export type CreateKRIInput = z.infer<typeof CreateKRIDto>;
export type UpdateKRIInput = z.infer<typeof UpdateKRIDto>;
export type KRIQueryInput = z.infer<typeof KRIQueryDto>;
export type RecordMeasurementInput = z.infer<typeof RecordMeasurementDto>;
export type HistoryQueryInput = z.infer<typeof HistoryQueryDto>;
