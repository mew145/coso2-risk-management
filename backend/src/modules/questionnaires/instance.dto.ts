import { z } from 'zod';
import { ApprovalStatus } from '../../generated/prisma/client.js';

export const CreateInstanceDto = z.object({
  projectId: z.string().uuid('projectId debe ser un UUID válido'),
  templateId: z.string().uuid('templateId debe ser un UUID válido'),
  auditorId: z.string().uuid('auditorId debe ser un UUID válido'),
  dueDate: z.string().datetime({ offset: true }).optional(),
});

export const UpdateInstanceDueDateDto = z.object({
  dueDate: z.string().datetime({ offset: true }).nullable(),
});

export const UpdateResponseDto = z.object({
  designAnswer: z.enum(['SI', 'NO', 'NA']).nullable().optional(),
  complianceScore: z.number().int().min(0).max(5).nullable().optional(),
  workPaperRef: z.string().trim().max(200).optional(),
  doneBy: z.string().trim().max(200).optional(),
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
  comment: z.string().max(500).optional(),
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
export type InstanceQueryInput = z.infer<typeof InstanceQueryDto>;
