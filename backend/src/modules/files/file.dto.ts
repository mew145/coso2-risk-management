import { z } from 'zod';

/** Entidades que pueden tener archivos adjuntos (todas resuelven a un proyecto). */
export const FILE_ENTITY_TYPES = [
  'QuestionnaireInstance',
  'QuestionResponse',
  'Risk',
  'KRI',
  'ControlDeficiency',
  'SamplingProcedure',
  'AuditProject',
] as const;

export type FileEntityType = (typeof FILE_ENTITY_TYPES)[number];

export const FileQueryDto = z.object({
  entityType: z.enum(FILE_ENTITY_TYPES, { message: 'Tipo de entidad no válido' }),
  entityId: z.string().uuid('entityId debe ser un UUID válido'),
});

/** Campos multipart que acompañan al archivo en POST /files/upload. */
export const FileUploadBodyDto = FileQueryDto;

export type FileQueryInput = z.infer<typeof FileQueryDto>;
export type InstanceTransitionQueryInput = { limit?: string };
