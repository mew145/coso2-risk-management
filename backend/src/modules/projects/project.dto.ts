import { z } from 'zod';
import { ProjectStatus } from '../../generated/prisma/client.js';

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
export type AssignTeamInput = z.infer<typeof AssignTeamDto>;
export type ProjectQueryInput = z.infer<typeof ProjectQueryDto>;
