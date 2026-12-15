import { z } from 'zod';
import { ProjectStatus, ReportStage } from '../../generated/prisma/client.js';

// CGR § 4 — perfil entidad
export const EntityProfileDto = z.object({
  naturaleza_juridica: z.string().trim().max(500).optional(),
  sector_economico: z.string().trim().max(200).optional(),
  tamano_operacional: z
    .object({
      empleados: z.coerce.number().int().min(0).optional(),
      presupuesto: z.coerce.number().min(0).optional(),
    })
    .partial()
    .optional(),
  cambios_recientes: z.array(z.string().trim().max(1000)).max(50).default([]),
  evaluaciones_previas: z
    .array(
      z.object({
        fecha: z.string().trim().max(50),
        resultado: z.string().trim().max(500),
        fuente: z.string().trim().max(200),
      }),
    )
    .max(50)
    .default([]),
});

// §7.2.1 b) — categorías de objetivos examinadas
export const CATEGORIAS_OBJETIVOS = ['OPERACIONES', 'INFORMACION', 'CUMPLIMIENTO'] as const;

// §7.2.1 — campos del encabezado del informe (fecha de corte, origen de la orden,
// categorías de objetivos, informes de responsabilidad NAG 216.06)
const ProjectReportFieldsDto = {
  fechaCorte: z.coerce.date().nullable().optional(),
  origenOrden: z.string().trim().max(1000).nullable().optional(),
  categoriasObjetivos: z
    .array(z.enum(CATEGORIAS_OBJETIVOS, { message: 'Categoría de objetivo inválida' }))
    .max(3)
    .transform((arr) => [...new Set(arr)])
    .optional(),
  informesResponsabilidad: z.array(z.string().trim().min(1).max(500)).max(50).optional(),
};

export const CreateProjectDto = z
  .object({
    clientId: z.string().uuid('clientId debe ser un UUID válido'),
    name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(200),
    evaluationPeriodStart: z.coerce.date(),
    evaluationPeriodEnd: z.coerce.date(),
    scope: z.string().trim().max(2000).optional(),
    managerId: z.string().uuid('managerId debe ser un UUID válido'),
    supervisorId: z.string().uuid('supervisorId debe ser un UUID válido'),
    auditorIds: z.array(z.string().uuid()).max(50).default([]),
    ...ProjectReportFieldsDto,
  })
  .refine((d) => d.evaluationPeriodStart < d.evaluationPeriodEnd, {
    message: 'La fecha de inicio debe ser anterior a la fecha de fin',
    path: ['evaluationPeriodStart'],
  });

export const UpdateProjectDto = z
  .object({
    name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(200).optional(),
    evaluationPeriodStart: z.coerce.date().optional(),
    evaluationPeriodEnd: z.coerce.date().optional(),
    scope: z.string().trim().max(2000).optional(),
    managerId: z.string().uuid('managerId debe ser un UUID válido').optional(),
    supervisorId: z.string().uuid('supervisorId debe ser un UUID válido').optional(),
    // CGR — Informe Ejecutivo
    strengths: z.array(z.string().trim().max(1000)).max(50).optional(),
    paragraphEmphasis: z.string().trim().max(4000).nullable().optional(),
    // CGR § 4 — perfil entidad
    entityProfile: EntityProfileDto.nullable().optional(),
    ...ProjectReportFieldsDto,
  })
  .refine(
    (d) =>
      d.evaluationPeriodStart === undefined ||
      d.evaluationPeriodEnd === undefined ||
      d.evaluationPeriodStart < d.evaluationPeriodEnd,
    { message: 'La fecha de inicio debe ser anterior a la fecha de fin', path: ['evaluationPeriodStart'] },
  );

export const ChangeStatusDto = z.object({
  status: z.nativeEnum(ProjectStatus),
});

// CGR § 7.3 — transición ciclo informe
export const ChangeReportStageDto = z.object({
  stage: z.nativeEnum(ReportStage),
  // Motivo obligatorio: queda en la trazabilidad (reason del AuditLog).
  comment: z.string().trim().min(3, 'Indica el motivo del cambio de etapa').max(500),
});

export const AssignTeamDto = z.object({
  managerId: z.string().uuid('managerId debe ser un UUID válido'),
  supervisorId: z.string().uuid('supervisorId debe ser un UUID válido'),
  auditorIds: z.array(z.string().uuid()).max(50).default([]),
});

export const ProjectQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
  clientId: z.string().uuid().optional(),
});

export type CreateProjectInput = z.infer<typeof CreateProjectDto>;
export type UpdateProjectInput = z.infer<typeof UpdateProjectDto>;
export type ChangeStatusInput = z.infer<typeof ChangeStatusDto>;
export type ChangeReportStageInput = z.infer<typeof ChangeReportStageDto>;
export type AssignTeamInput = z.infer<typeof AssignTeamDto>;
export type ProjectQueryInput = z.infer<typeof ProjectQueryDto>;
export type EntityProfileInput = z.infer<typeof EntityProfileDto>;
