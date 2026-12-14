import { z } from 'zod';
import { ApprovalStatus } from '../../generated/prisma/client.js';

export const CreateInstanceDto = z.object({
  projectId: z.string().uuid('projectId debe ser un UUID válido'),
  templateId: z.string().uuid('templateId debe ser un UUID válido'),
  auditorId: z.string().uuid('auditorId debe ser un UUID válido'),
  dueDate: z.string().datetime({ offset: true }).optional(),
  // "Supervisado por" (Tabla Nº 3). Default: supervisor del proyecto.
  supervisorId: z.string().uuid('supervisorId debe ser un UUID válido').optional(),
});

export const UpdateInstanceDueDateDto = z.object({
  dueDate: z.string().datetime({ offset: true }).nullable(),
});

// CGR § 6.3 — 3 preguntas estructuradas de pruebas de cumplimiento
export const ComplianceTestsDto = z.object({
  aplicaron: z.string().trim().max(2000).optional(),
  comoSeLlevaron: z.string().trim().max(2000).optional(),
  quienRealizo: z.string().trim().max(2000).optional(),
});

export const UpdateResponseDto = z.object({
  designAnswer: z.enum(['SI', 'NO', 'NA']).nullable().optional(),
  complianceScore: z.number().int().min(0).max(5).nullable().optional(),
  // Ref. PT de eficacia (Tabla Nº 3, §5.16.2 g)
  workPaperRef: z.string().trim().max(200).optional(),
  // Ref. PT de diseño (Tabla Nº 3, §5.16.2 e)
  workPaperRefDesign: z.string().trim().max(200).optional(),
  // Obligatoria cuando designAnswer = NA (G/CE-018 v2 p. 50)
  naJustification: z.string().trim().max(2000).nullable().optional(),
  doneBy: z.string().trim().max(200).optional(),
  complianceTests: ComplianceTestsDto.nullable().optional(),
  subChecks: z
    .array(
      z.object({
        subQuestionId: z.string().uuid(),
        isChecked: z.boolean(),
      }),
    )
    .max(50)
    .optional(),
});

export const ChangeInstanceStatusDto = z.object({
  status: z.nativeEnum(ApprovalStatus),
  // Motivo obligatorio: queda en la trazabilidad (reason del AuditLog).
  comment: z.string().trim().min(3, 'Indica el motivo del cambio de estado').max(500),
});

// ISA 230 ¶16 — reapertura excepcional de instancia APROBADO
export const ReopenInstanceDto = z.object({
  reason: z
    .string()
    .trim()
    .min(20, 'El motivo de reapertura debe tener al menos 20 caracteres')
    .max(2000),
});

export const InstanceQueryDto = z.object({
  projectId: z.string().uuid().optional(),
  auditorId: z.string().uuid().optional(),
  templateId: z.string().uuid().optional(),
  status: z.nativeEnum(ApprovalStatus).optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export type CreateInstanceInput = z.infer<typeof CreateInstanceDto>;
export type UpdateInstanceDueDateInput = z.infer<typeof UpdateInstanceDueDateDto>;
export type UpdateResponseInput = z.infer<typeof UpdateResponseDto>;
export type ChangeInstanceStatusInput = z.infer<typeof ChangeInstanceStatusDto>;
export type InstanceTransitionQueryInput = { limit?: string };
export type ReopenInstanceInput = z.infer<typeof ReopenInstanceDto>;
export type InstanceQueryInput = z.infer<typeof InstanceQueryDto>;
