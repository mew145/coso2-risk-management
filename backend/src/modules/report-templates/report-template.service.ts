import { prisma } from '../../config/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { reportTemplateRepository } from './report-template.repository.js';
import {
  assertProjectAccess,
  assertProjectsAccess,
  assertClientAccess,
} from '../../shared/utils/access.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
import { getMetric, listMetrics, type MetricContext, type MetricResult } from './metric-catalog.js';
import { PAGE, sectionTitle, newSectionPage, drawKpiTile } from '../reports/renderers/pdf-styles.js';
import { createStatDoc, statCover, attachStatFooter, formatDate } from '../reports/renderers/stat-report-base.js';
import { drawChartBlock } from '../reports/renderers/chart-block.js';
import type { ChartKind, ChartSpec } from '../reports/chart-svg/types.js';
import type {
  CreateReportTemplateInput,
  UpdateReportTemplateInput,
  ReportWidget,
  MetricCtx,
} from './report-template.dto.js';

/** Mapea el tipo de widget a un ChartKind del motor (table → barras). */
function widgetKind(type: string): ChartKind {
  if (type === 'table') return 'bar';
  return type as ChartKind;
}

/** Construye un ChartSpec desde el resultado neutral de una métrica. */
function toSpec(widget: ReportWidget, result: MetricResult): ChartSpec {
  const kind = widgetKind(widget.type);
  const catLen = result.categories?.length ?? result.series[0]?.data.length ?? 4;
  const horizontal = kind === 'bar' && catLen > 5;
  const height = kind === 'heatmap' ? 80 + (result.heatmap?.yLabels.length ?? 4) * 22
    : horizontal ? 40 + catLen * 26
    : kind === 'radar' ? 320
    : 260;
  return {
    kind,
    title: widget.title,
    width: PAGE.contentWidth,
    height,
    categories: result.categories,
    series: result.series,
    options: {
      horizontal,
      max: result.max,
      valueFmt: result.valueFmt,
      heatmap: result.heatmap,
      gaugeValue: result.gaugeValue,
      showLegend: result.series.length > 1,
    },
  };
}

export class ReportTemplateService {
  async list(ownerId: string, cursor?: string, limit?: number) {
    return reportTemplateRepository.findAll(ownerId, cursor, limit);
  }

  /** Solo el dueño de la plantilla o un ADMIN pueden leerla/modificarla. */
  async getById(id: string, userId: string, role: string) {
    const t = await reportTemplateRepository.findById(id);
    if (!t) throw AppError.notFound('Plantilla no encontrada');
    if (t.ownerId !== userId && role !== 'ADMIN') {
      throw AppError.forbidden('No tiene acceso a esta plantilla');
    }
    return t;
  }

  /** Verifica acceso a proyecto/cliente/proyectos indicados en el contexto de la métrica. */
  async assertCtxAccess(ctx: MetricCtx | undefined, userId: string, role: string): Promise<void> {
    if (!ctx) return;
    const ids = [
      ...(ctx.projectId ? [ctx.projectId] : []),
      ...(ctx.projectIds ?? []),
      ...(ctx.clientId ? [ctx.clientId] : []),
    ];
    if (ids.some((v) => !UUID_RE.test(v))) {
      throw AppError.badRequest('Identificador de proyecto o cliente inválido');
    }
    if (ctx.projectId) await assertProjectAccess(ctx.projectId, userId, role);
    if (ctx.projectIds?.length) await assertProjectsAccess(ctx.projectIds, userId, role);
    if (ctx.clientId) await assertClientAccess(ctx.clientId, userId, role);
  }

  async create(dto: CreateReportTemplateInput, ownerId: string, ip?: string) {
    return prisma.$transaction(async (tx) => {
      const t = await reportTemplateRepository.create({ ...dto, ownerId }, tx);
      await this._audit(ownerId, 'CREATE', t.id, { name: dto.name, widgets: dto.layout.length }, ip, tx);
      return t;
    });
  }

  async update(id: string, dto: UpdateReportTemplateInput, userId: string, role: string, ip?: string) {
    await this.getById(id, userId, role);
    return prisma.$transaction(async (tx) => {
      const t = await reportTemplateRepository.update(id, dto, tx);
      await this._audit(userId, 'UPDATE', id, { name: dto.name }, ip, tx);
      return t;
    });
  }

  async remove(id: string, userId: string, role: string, ip?: string) {
    await this.getById(id, userId, role);
    await prisma.$transaction(async (tx) => {
      await reportTemplateRepository.softDelete(id, tx);
      await this._audit(userId, 'DELETE', id, {}, ip, tx);
    });
    return { id };
  }

  /** Datos de UNA métrica para la preview en pantalla (recharts). */
  async metricData(key: string, ctx: MetricCtx) {
    const def = getMetric(key);
    if (!def) throw AppError.badRequest('Métrica desconocida');
    const result = await def.load(ctx as MetricContext);
    return { key, kind: def.defaultKind, ...result };
  }

  catalog() {
    return listMetrics();
  }

  /** Renderiza una definición (layout) a PDF. Reusa el mismo motor de gráficos que los reportes fijos. */
  async renderDefinitionPdf(
    def: { name: string; scope: 'PROJECT' | 'PORTFOLIO'; layout: ReportWidget[] },
    ctx: MetricCtx,
    userId: string,
    ip?: string,
  ): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
    const generatedAt = new Date();
    const contextLabel = await this._contextLabel(ctx);

    const { doc, done } = createStatDoc({
      title: `${def.name} — Reporte personalizado`,
      subject: 'Reporte personalizado (constructor)',
      generatedAt,
    });

    statCover(doc, {
      title: def.name,
      subtitle: 'Reporte personalizado generado con el constructor de Delta Consult.',
      tag: 'Reporte Personalizado',
      year: generatedAt.getFullYear(),
      info: [
        { label: 'Alcance', value: def.scope === 'PORTFOLIO' ? 'Portafolio' : 'Proyecto' },
        { label: 'Contexto', value: contextLabel },
        { label: 'Widgets', value: String(def.layout.length) },
        { label: 'Fecha de Emisión', value: formatDate(generatedAt) },
      ],
    });

    newSectionPage(doc, def.name);
    sectionTitle(doc, 'Reporte Personalizado', def.name, contextLabel);

    const widgets = [...def.layout].sort((a, b) => a.grid.y - b.grid.y || a.grid.x - b.grid.x);
    for (const widget of widgets) {
      const metric = getMetric(widget.metricKey);
      if (!metric) continue;
      const result = await metric.load(ctx as MetricContext);

      if (widget.type === 'kpi' || metric.defaultKind === 'kpi') {
        const value = result.kpi?.value ?? (result.series[0]?.data[0] !== undefined ? String(result.series[0]!.data[0]) : '—');
        drawKpiTile(doc, PAGE.margin, doc.y, PAGE.contentWidth, 60, value, widget.title ?? metric.label, { accent: 'navy', sublabel: result.kpi?.sublabel });
        doc.y += 76;
        continue;
      }
      if (result.empty || (result.series.length === 0 && !result.heatmap)) {
        sectionTitle(doc, '', widget.title ?? metric.label, 'Sin datos para este indicador.');
        continue;
      }
      drawChartBlock(doc, toSpec(widget, result), { caption: widget.title ?? metric.label });
    }

    attachStatFooter(doc, `${def.name.slice(0, 30)} · ${formatDate(generatedAt)}`);
    doc.end();
    const buffer = await done;

    // EXPORT (lectura): el PDF ya está generado; un fallo de auditoría se loguea
    // (bestEffort) y no hace perder la respuesta.
    await writeAuditLog({
      userId,
      action: 'EXPORT',
      entityType: 'ReportTemplate',
      entityId: 'custom',
      newValues: { reportType: 'custom', name: def.name },
      ipAddress: ip ?? null,
    }, { bestEffort: true });

    return { buffer, filename: `reporte-${def.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.pdf`, contentType: 'application/pdf' };
  }

  private async _contextLabel(ctx: MetricCtx): Promise<string> {
    if (ctx.projectId) {
      const p = await prisma.auditProject.findUnique({ where: { id: ctx.projectId }, select: { name: true } });
      return p?.name ?? '—';
    }
    if (ctx.clientId) {
      const c = await prisma.client.findUnique({ where: { id: ctx.clientId }, select: { businessName: true } });
      return c?.businessName ?? '—';
    }
    if (ctx.projectIds?.length) return `${ctx.projectIds.length} proyectos`;
    return '—';
  }

  private async _audit(
    userId: string,
    action: 'CREATE' | 'UPDATE' | 'DELETE',
    entityId: string,
    values: Record<string, unknown>,
    ip: string | undefined,
    tx: Prisma.TransactionClient,
  ) {
    await writeAuditLog({
      userId,
      action,
      entityType: 'ReportTemplate',
      entityId,
      newValues: values,
      ipAddress: ip ?? null,
    }, { tx });
  }
}

export const reportTemplateService = new ReportTemplateService();
