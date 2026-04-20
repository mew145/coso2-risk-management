import { z } from 'zod';
import { ApprovalStatus } from '../../generated/prisma/client.js';

export const CreateInstanceDto = z.object({
  projectId: z.string().uuid('projectId debe ser un UUID válido'),
  templateId: z.string().uuid('templateId debe ser un UUID válido'),
  auditorId: z.string().uuid('auditorId debe ser un UUID válido'),
});

export const UpdateResponseDto = z.object({
  designAnswer: z.enum(['SI', 'NO', 'NA']).nullable().optional(),
  complianceScore: z.number().int().min(0).max(5).nullable().optional(),
  workPaperRef: z.string().optional(),
  doneBy: z.string().optional(),
  subChecks: z
    .array(
      z.object({
        subQuestionId: z.string().uuid(),
        isChecked: z.boolean(),
      }),
    )
    .optional(),
});

export const ChangeInstanceStatusDto = z.object({
  status: z.nativeEnum(ApprovalStatus),
});

export const InstanceQueryDto = z.object({
  projectId: z.string().uuid().optional(),
  auditorId: z.string().uuid().optional(),
  templateId: z.string().uuid().optional(),
  status: z.nativeEnum(ApprovalStatus).optional(),
});

export type CreateInstanceInput = z.infer<typeof CreateInstanceDto>;
export type UpdateResponseInput = z.infer<typeof UpdateResponseDto>;
export type ChangeInstanceStatusInput = z.infer<typeof ChangeInstanceStatusDto>;
export type InstanceQueryInput = z.infer<typeof InstanceQueryDto>;
