import { z } from 'zod';

const DeficiencyTypeEnum = z.enum([
  'CONTROL_INEXISTENTE',
  'CONTROL_NO_DISENADO',
  'CONTROL_MAL_APLICADO',
  'NINGUNA',
]);

const SignificatividadEnum = z.enum([
  'MUY_SIGNIFICATIVAS',
  'SIGNIFICATIVAS',
  'NO_SIGNIFICATIVAS',
]);

/** Etiquetas oficiales Tabla Nº 5 (G/CE-018 v2, p. 78). */
export const TIPO_DEFICIENCIA_LABEL: Record<string, string> = {
  CONTROL_INEXISTENTE: 'Control inexistente',
  CONTROL_NO_DISENADO: 'Control no diseñado',
  CONTROL_MAL_APLICADO: 'Control no aplicado o mal aplicado',
  NINGUNA: 'Ninguna',
};

/** Etiquetas Tabla Nº 6 (G/CE-018 v2, p. 78). */
export const SIGNIFICATIVIDAD_LABEL: Record<string, string> = {
  MUY_SIGNIFICATIVAS: 'Muy significativa',
  SIGNIFICATIVAS: 'Significativa',
  NO_SIGNIFICATIVAS: 'No significativa',
};

const fechaNullable = z.coerce.date({ error: 'Fecha de implantación inválida' }).nullable().optional();

export const CreateDeficiencyDto = z.object({
  instanceId: z.string().uuid('ID de instancia inválido'),
  responseId: z.string().uuid().optional(),
  componentId: z.string().uuid('ID de componente inválido'),
  factorId: z.string().uuid().optional(),
  deficiencyType: DeficiencyTypeEnum,
  // Tabla Nº 6: la significatividad se DERIVA del CPO del componente (diagnóstico
  // vigente). Si se envía, debe coincidir con la derivada; si no, se rechaza.
  significatividad: SignificatividadEnum.optional(),
  titulo: z.string().trim().min(3, 'Título requerido').max(300),
  condicion: z.string().max(4000).optional().default(''),
  criterio: z.string().max(4000).optional().default(''),
  causa: z.string().max(4000).optional().default(''),
  efecto: z.string().max(4000).optional().default(''),
  recomendacion: z.string().max(4000).nullable().optional(),
  comentariosResponsables: z.string().max(4000).nullable().optional(),
  opinionResponsables: z.string().max(4000).nullable().optional(),
  recomendacionAceptada: z.boolean().nullable().optional(),
  fechaImplantacion: fechaNullable,
});

export const UpdateDeficiencyDto = z.object({
  deficiencyType: DeficiencyTypeEnum.optional(),
  // Solo se acepta si coincide con la significatividad derivada del CPO (Tabla Nº 6).
  significatividad: SignificatividadEnum.optional(),
  titulo: z.string().trim().min(3).max(300).optional(),
  condicion: z.string().max(4000).optional(),
  criterio: z.string().max(4000).optional(),
  causa: z.string().max(4000).optional(),
  efecto: z.string().max(4000).optional(),
  recomendacion: z.string().max(4000).nullable().optional(),
  // §7.2.2 f) y Tabla Nº 7
  comentariosResponsables: z.string().max(4000).nullable().optional(),
  opinionResponsables: z.string().max(4000).nullable().optional(),
  // §7.2.2 f) aceptación de la recomendación · §7.4 cronograma de implantación
  recomendacionAceptada: z.boolean().nullable().optional(),
  fechaImplantacion: fechaNullable,
  // Optimistic locking OBLIGATORIO: version que el cliente tenía al cargar. Mismatch → 409.
  expectedVersion: z.coerce.number({ error: 'expectedVersion es obligatorio (control de concurrencia)' }).int().min(0),
});

export const DeficiencyQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  instanceId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  componentId: z.string().uuid().optional(),
  significatividad: SignificatividadEnum.optional(),
  deficiencyType: DeficiencyTypeEnum.optional(),
  // §7.4 seguimiento: SI = aceptada, NO = rechazada, PENDIENTE = sin respuesta de la entidad
  recomendacionAceptada: z.enum(['SI', 'NO', 'PENDIENTE']).optional(),
  // §7.4 seguimiento: implantación comprometida hasta esta fecha (inclusive)
  fechaImplantacionHasta: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Fecha inválida')
    .optional(),
});

export type CreateDeficiencyInput = z.infer<typeof CreateDeficiencyDto>;
export type UpdateDeficiencyInput = z.infer<typeof UpdateDeficiencyDto>;
export type DeficiencyQueryInput = z.infer<typeof DeficiencyQueryDto>;
