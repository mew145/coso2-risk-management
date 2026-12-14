import { z } from 'zod';
import { getMetric } from './metric-catalog.js';

export const WIDGET_TYPES = ['kpi', 'bar', 'line', 'pie', 'donut', 'radar', 'heatmap', 'table'] as const;

const GridSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  w: z.number().int().min(1).max(12),
  h: z.number().int().min(1).max(20),
});

export const WidgetSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(WIDGET_TYPES),
  metricKey: z.string().refine((k) => !!getMetric(k), { message: 'Métrica desconocida' }),
  title: z.string().max(120).optional(),
  grid: GridSchema,
  options: z.record(z.string(), z.unknown()).optional(),
});

const ScopeSchema = z.enum(['PROJECT', 'PORTFOLIO']);
const CtxSchema = z.object({
  projectId: z.string().uuid().optional(),
  projectIds: z.array(z.string().uuid()).max(20).optional(),
  clientId: z.string().uuid().optional(),
});

export const CreateReportTemplateDto = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(500).optional(),
  scope: ScopeSchema.default('PROJECT'),
  layout: z.array(WidgetSchema).max(40),
});

export const UpdateReportTemplateDto = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  scope: ScopeSchema.optional(),
  layout: z.array(WidgetSchema).max(40).optional(),
});

export const ReportTemplateQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const RenderSavedDto = z.object({ ctx: CtxSchema });
export const RenderInlineDto = z.object({
  definition: z.object({ name: z.string().trim().min(1).max(120), scope: ScopeSchema.default('PROJECT'), layout: z.array(WidgetSchema).max(40) }),
  ctx: CtxSchema,
});

export type CreateReportTemplateInput = z.infer<typeof CreateReportTemplateDto>;
export type UpdateReportTemplateInput = z.infer<typeof UpdateReportTemplateDto>;
export type ReportTemplateQueryInput = z.infer<typeof ReportTemplateQueryDto>;
export type ReportWidget = z.infer<typeof WidgetSchema>;
export type RenderInlineInput = z.infer<typeof RenderInlineDto>;
export type MetricCtx = z.infer<typeof CtxSchema>;
