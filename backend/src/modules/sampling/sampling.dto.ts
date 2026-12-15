import { z } from 'zod';

const SamplingTypeEnum = z.enum(['CRITERIO', 'ESTADISTICO']);
export const SamplingConclusionEnum = z.enum(['ACEPTABLE', 'INACEPTABLE']);

const pct = (label: string) =>
  z.coerce
    .number({ error: `${label} debe ser numérico` })
    .min(0, `${label} debe estar entre 0 y 100`)
    .max(100, `${label} debe estar entre 0 y 100`)
    .nullable()
    .optional();

const baseFields = {
  type: SamplingTypeEnum,
  universo: z.coerce.number().int().min(1, 'Universo debe ser ≥ 1'),
  muestra: z.coerce.number().int().min(1, 'Muestra debe ser ≥ 1'),
  criterio: z.string().trim().max(2000).nullable().optional(),
  // §6.4.2 a): riesgo de aceptación incorrecta / confianza (= 100 − riesgo)
  confianza: pct('El nivel de confianza'),
  riesgoAceptacion: pct('El riesgo de aceptación incorrecta'),
  // §6.4.2 a): porcentaje máximo aceptable de desvío (tasa de desviación tolerable)
  errorTolerable: pct('El porcentaje máximo aceptable de desvío'),
  // §6.4.2 a): porcentaje de desvío esperado (no puede exceder el máximo aceptable)
  desvioEsperado: pct('El porcentaje de desvío esperado'),
  // §6.4.2 d): número de desvíos y % de desvío en la muestra
  numeroDesvios: z.coerce.number().int().min(0, 'El número de desvíos no puede ser negativo').nullable().optional(),
  desvioMuestra: pct('El porcentaje de desvío de la muestra'),
  // §6.4.2 d): límite superior de desvíos en el universo (desvío muestra + margen por riesgo de muestreo)
  limiteSuperior: pct('El límite superior de desvío'),
  // §6.4.2 d): resultado aceptable / inaceptable frente al desvío máximo
  conclusion: SamplingConclusionEnum.nullable().optional(),
  // Control (pregunta del cuestionario) cuyo funcionamiento se comprueba
  mainQuestionId: z.string().uuid('Control inválido').nullable().optional(),
  metodologia: z.string().trim().min(3, 'Metodología requerida').max(4000),
  hallazgos: z.string().trim().max(4000).nullable().optional(),
};

export const CreateSamplingDto = z.object({
  instanceId: z.string().uuid('ID de instancia inválido'),
  ...baseFields,
});

export const UpdateSamplingDto = z.object(baseFields).partial().extend({
  // Optimistic locking OBLIGATORIO: version que el cliente tenía al cargar. Mismatch → 409.
  expectedVersion: z.coerce.number({ error: 'expectedVersion es obligatorio (control de concurrencia)' }).int().min(0),
});

export const SamplingQueryDto = z.object({
  instanceId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  type: SamplingTypeEnum.optional(),
  conclusion: SamplingConclusionEnum.optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type CreateSamplingInput = z.infer<typeof CreateSamplingDto>;
export type UpdateSamplingInput = z.infer<typeof UpdateSamplingDto>;
export type SamplingQueryInput = z.infer<typeof SamplingQueryDto>;
