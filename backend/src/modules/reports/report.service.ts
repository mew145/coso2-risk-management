import { prisma } from '../../config/prisma.js';
import { accessibleProjectIds, assertProjectAccess, isGlobalRole } from '../../shared/utils/access.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { expertService } from '../expert/expert.service.js';
import { instanceService } from '../questionnaires/instance.service.js';
import { riskRepository } from '../risks/risk.repository.js';
import { kriRepository } from '../kri/kri.repository.js';
import type { Response } from 'express';
import {
  renderDiagnosisPdf,
  streamDiagnosisPdf,
  type ComponentResult,
  type FactorResult,
} from './renderers/diagnosis-pdf.js';
import { renderResponsesXlsx } from './renderers/responses-xlsx.js';
import { renderRisksXlsx } from './renderers/risks-xlsx.js';
import {
  renderExecutiveSummaryPdf,
  type ComponentSummary,
  type KRISummary,
  type RiskSummary,
} from './renderers/executive-summary-pdf.js';
import { renderConsolidatedPdf, type ProjectBlock } from './renderers/consolidated-pdf.js';
import {
  renderCGRExecutivePdf,
  type CGRExecutiveDeficiency,
  type CGRExecutiveInput,
  type CGRExecutiveSampling,
} from './renderers/executive-report-cgr.js';
import {
  renderCGRAnalyticalPdf,
  type CGRAnalyticalInput,
  type CGRDeficiencyDetail,
} from './renderers/analytical-report-cgr.js';
import { deficiencyRepository } from '../deficiencies/deficiency.repository.js';
import { renumerarDeficiencias } from '../deficiencies/deficiency.service.js';
import { TIPO_DEFICIENCIA_LABEL } from '../deficiencies/deficiency.dto.js';
import { samplingRepository } from '../sampling/sampling.repository.js';
import {
  renderPlanillaDisenioXlsx,
  type PlanillaDisenioRow,
} from './renderers/planilla-disenio.js';
import {
  renderPlanillaFuncionamientoXlsx,
  type PlanillaFuncRow,
} from './renderers/planilla-funcionamiento.js';
import { deriveBinary } from '../expert/engine/cgr-engine.js';
import {
  CGR_FORM_COMPONENT,
  normalizeFormCode,
  thresholdForEscala,
  type ProjectCpoResult,
} from './cgr-project-cpo.js';
import { loadProjectCPO, resolveFechaEmision } from './cgr-project-data.js';
import { dashboardService } from '../dashboard/dashboard.service.js';
import { clientService } from '../projects/client.service.js';
import { renderMadurezCosoPdf } from './renderers/madurez-coso-pdf.js';
import { renderMapaRiesgosPdf } from './renderers/mapa-riesgos-pdf.js';
import { renderTableroKriPdf } from './renderers/tablero-kri-pdf.js';
import { renderDeficienciasCgrPdf } from './renderers/deficiencias-cgr-pdf.js';
import { renderComparativoPortafolioPdf } from './renderers/comparativo-portafolio-pdf.js';
import { renderEvolucionClientePdf } from './renderers/evolucion-cliente-pdf.js';
import { renderEjecutivoVisualPdf } from './renderers/ejecutivo-visual-pdf.js';
import { renderCoberturaAvancePdf } from './renderers/cobertura-avance-pdf.js';

interface ReportOutput {
  buffer: Buffer;
  filename: string;
  contentType: string;
}

// Caps por reporte (anti-OOM). Si se excede, sugerir filtros más estrictos.
const MAX_ITEMS_PER_REPORT = 5000;

function slug(s: string, max = 40): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max) || 'reporte';
}

export class ReportService {
  async renderDiagnosisPdf(instanceId: string, userId: string, ipAddress?: string): Promise<ReportOutput> {
    const [instance, diagnosis] = await Promise.all([
      instanceService.getInstanceDetail(instanceId),
      expertService.getLatestDiagnosis(instanceId).catch((err: unknown) => {
        if (err instanceof AppError && err.statusCode === 404) {
          throw AppError.badRequest(
            'La instancia no tiene diagnóstico emitido. Ejecute el motor experto primero.',
          );
        }
        throw err;
      }),
    ]);

    const auditor = await prisma.user.findUnique({
      where: { id: instance.auditorId },
      select: { fullName: true, email: true },
    });

    const auditorName = auditor ? auditor.fullName || auditor.email : '—';

    const buffer = await renderDiagnosisPdf({
      projectName: instance.project.name,
      clientName: instance.project.client.businessName,
      questionnaireName: instance.template.name,
      questionnaireCode: instance.template.formCode,
      auditorName,
      generatedAt: new Date(),
      overallAssessment: diagnosis.overallAssessment ?? 'NO_EVALUADO',
      componentResults: (diagnosis.componentResults ?? []) as unknown as ComponentResult[],
      factorResults: (diagnosis.factorResults ?? []) as unknown as FactorResult[],
      recommendations: (diagnosis.recommendations ?? []) as unknown as string[],
      cgrLabels: (diagnosis.engineVersion ?? '').startsWith('v3'),
    });

    await writeAuditLog({
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: instanceId,
        newValues: { reportType: 'diagnosis-pdf', instanceId },
        ipAddress: ipAddress ?? null,
      }, { bestEffort: true });

    const filename = `diagnostico-${slug(instance.project.client.businessName)}-${slug(instance.template.formCode, 20)}.pdf`;
    return { buffer, filename, contentType: 'application/pdf' };
  }

  /**
   * Streaming variant: pipea PDF directo al response (memoria pico mínima).
   * Preferir sobre `renderDiagnosisPdf` para PDFs grandes.
   */
  async streamDiagnosisPdf(
    instanceId: string,
    userId: string,
    res: Response,
    ipAddress?: string,
  ): Promise<void> {
    const [instance, diagnosis] = await Promise.all([
      instanceService.getInstanceDetail(instanceId),
      expertService.getLatestDiagnosis(instanceId).catch((err: unknown) => {
        if (err instanceof AppError && err.statusCode === 404) {
          throw AppError.badRequest(
            'La instancia no tiene diagnóstico emitido. Ejecute el motor experto primero.',
          );
        }
        throw err;
      }),
    ]);

    const auditor = await prisma.user.findUnique({
      where: { id: instance.auditorId },
      select: { fullName: true, email: true },
    });
    const auditorName = auditor ? auditor.fullName || auditor.email : '—';

    const filename = `diagnostico-${slug(instance.project.client.businessName)}-${slug(instance.template.formCode, 20)}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    await streamDiagnosisPdf(res, {
      projectName: instance.project.name,
      clientName: instance.project.client.businessName,
      questionnaireName: instance.template.name,
      questionnaireCode: instance.template.formCode,
      auditorName,
      generatedAt: new Date(),
      overallAssessment: diagnosis.overallAssessment ?? 'NO_EVALUADO',
      componentResults: (diagnosis.componentResults ?? []) as unknown as ComponentResult[],
      factorResults: (diagnosis.factorResults ?? []) as unknown as FactorResult[],
      recommendations: (diagnosis.recommendations ?? []) as unknown as string[],
      cgrLabels: (diagnosis.engineVersion ?? '').startsWith('v3'),
    });

    await writeAuditLog({
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: instanceId,
        newValues: { reportType: 'diagnosis-pdf-stream', instanceId },
        ipAddress: ipAddress ?? null,
      }, { bestEffort: true });
  }

  async renderResponsesXlsx(instanceId: string, userId: string, ipAddress?: string): Promise<ReportOutput> {
    const instance = await instanceService.getInstanceDetail(instanceId);

    const auditor = await prisma.user.findUnique({
      where: { id: instance.auditorId },
      select: { fullName: true, email: true },
    });
    const auditorName = auditor ? auditor.fullName || auditor.email : '—';

    const buffer = await renderResponsesXlsx({
      instanceId: instance.id,
      projectName: instance.project.name,
      clientName: instance.project.client.businessName,
      questionnaireName: instance.template.name,
      questionnaireCode: instance.template.formCode,
      auditorName,
      status: instance.status,
      createdAt: instance.createdAt,
      updatedAt: instance.updatedAt,
      progress: instance.progress,
      components: instance.components,
    });

    await writeAuditLog({
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: instanceId,
        newValues: { reportType: 'responses-xlsx', instanceId },
        ipAddress: ipAddress ?? null,
      }, { bestEffort: true });

    const filename = `respuestas-${slug(instance.project.client.businessName)}-${slug(instance.template.formCode, 20)}.xlsx`;
    return {
      buffer,
      filename,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  async renderRisksXlsx(projectId: string, userId: string, ipAddress?: string): Promise<ReportOutput> {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: {
        id: true,
        name: true,
        client: { select: { businessName: true } },
      },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    // Pre-flight check: rechazar si el proyecto excede límite (anti-OOM)
    const riskCount = await prisma.risk.count({ where: { projectId, deletedAt: null } });
    if (riskCount > MAX_ITEMS_PER_REPORT) {
      throw AppError.badRequest(
        `El proyecto tiene ${riskCount} riesgos. Máximo ${MAX_ITEMS_PER_REPORT} por reporte. Use filtros para reducir el volumen.`,
      );
    }

    const [risksPage, matrix] = await Promise.all([
      riskRepository.findAll({ projectId, limit: MAX_ITEMS_PER_REPORT }),
      riskRepository.matrixSummary(projectId),
    ]);

    const responsibleIds = Array.from(
      new Set(
        risksPage.items
          .map((r) => r.responsibleUserId)
          .filter((id): id is string => !!id),
      ),
    );

    const users = responsibleIds.length
      ? await prisma.user.findMany({
          where: { id: { in: responsibleIds } },
          select: { id: true, fullName: true, email: true },
        })
      : [];
    const userById = new Map(users.map((u) => [u.id, u]));

    const riskRows = risksPage.items.map((r) => {
      const responsible = r.responsibleUserId ? userById.get(r.responsibleUserId) : null;
      const responsibleName = responsible ? responsible.fullName || responsible.email : null;
      return {
        id: r.id,
        description: r.description,
        componentName: r.component?.name ?? null,
        probability: r.probability,
        impact: r.impact,
        riskLevel: r.riskLevel,
        category: r.category,
        responsibleName,
        status: r.status,
      };
    });

    const buffer = await renderRisksXlsx({
      projectName: project.name,
      clientName: project.client.businessName,
      generatedAt: new Date(),
      risks: riskRows,
      matrix,
    });

    await writeAuditLog({
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: projectId,
        newValues: { reportType: 'risks-xlsx', projectId, riskCount: riskRows.length },
        ipAddress: ipAddress ?? null,
      }, { bestEffort: true });

    const filename = `riesgos-${slug(project.client.businessName)}-${slug(project.name, 20)}.xlsx`;
    return {
      buffer,
      filename,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }
  async renderExecutiveSummaryPdf(projectId: string, userId: string, ipAddress?: string): Promise<ReportOutput> {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        evaluationPeriodStart: true,
        evaluationPeriodEnd: true,
        managerId: true,
        client: { select: { businessName: true } },
      },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const manager = await prisma.user.findUnique({
      where: { id: project.managerId },
      select: { fullName: true, email: true },
    });
    const managerName = manager ? manager.fullName || manager.email : '—';

    // Gather component summaries from all approved instance diagnoses
    const instances = await prisma.questionnaireInstance.findMany({
      where: { projectId },
      select: { id: true, templateId: true, status: true },
    });

    const componentSummaries: ComponentSummary[] = [];
    const componentMap = new Map<string, { name: string; assessments: string[]; count: number }>();

    for (const inst of instances) {
      try {
        const diagnosis = await expertService.getLatestDiagnosis(inst.id);
        const componentResults = (diagnosis.componentResults ?? []) as Array<{ name: string; linguistic: string }>;
        for (const cr of componentResults) {
          const existing = componentMap.get(cr.name);
          if (existing) {
            existing.assessments.push(cr.linguistic);
            existing.count++;
          } else {
            componentMap.set(cr.name, { name: cr.name, assessments: [cr.linguistic], count: 1 });
          }
        }
      } catch {
        // Instance has no diagnosis yet — skip
      }
    }

    const assessmentRank: Record<string, number> = { Deficiente: 0, Aceptable: 1, Satisfactorio: 2 };
    for (const [, v] of componentMap) {
      const sorted = [...v.assessments].sort((a, b) => (assessmentRank[a] ?? 0) - (assessmentRank[b] ?? 0));
      componentSummaries.push({ name: v.name, overallAssessment: sorted[0] ?? 'NO_EVALUADO', instanceCount: v.count });
    }

    // Risk summary (executive). Usar groupBy en lugar de cargar todo en memoria
    const riskGroups = await prisma.risk.groupBy({
      by: ['riskLevel'],
      where: { projectId, deletedAt: null },
      _count: { _all: true },
    });
    const riskSummary = { BAJO: 0, MEDIO: 0, ALTO: 0, CRITICO: 0, total: 0 };
    for (const g of riskGroups) {
      const k = g.riskLevel as keyof typeof riskSummary;
      if (k in riskSummary) {
        riskSummary[k] = g._count._all;
        riskSummary.total += g._count._all;
      }
    }

    // KRI summary
    const kris = await kriRepository.findAll({ projectId, limit: MAX_ITEMS_PER_REPORT });
    const kriSummary: KRISummary = { GREEN: 0, YELLOW: 0, RED: 0, total: kris.items.length };
    for (const k of kris.items) {
      const s = k.latestMeasurement?.status;
      if (s && s in kriSummary) {
        (kriSummary as unknown as Record<string, number>)[s]++;
      }
    }

    // Top recommendations — collect unique ones from all diagnoses, limit 10
    const recommendationSet = new Set<string>();
    for (const inst of instances) {
      try {
        const diagnosis = await expertService.getLatestDiagnosis(inst.id);
        const recs = (diagnosis.recommendations ?? []) as string[];
        for (const r of recs) recommendationSet.add(r);
        if (recommendationSet.size >= 10) break;
      } catch {
        // skip
      }
    }
    const topRecommendations = [...recommendationSet].slice(0, 10);

    const buffer = await renderExecutiveSummaryPdf({
      projectName: project.name,
      clientName: project.client.businessName,
      managerName,
      evaluationPeriodStart: project.evaluationPeriodStart,
      evaluationPeriodEnd: project.evaluationPeriodEnd,
      projectStatus: project.status,
      generatedAt: new Date(),
      componentSummaries,
      riskSummary,
      kriSummary,
      topRecommendations,
    });

    await writeAuditLog({
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: projectId,
        newValues: { reportType: 'executive-summary-pdf', projectId },
        ipAddress: ipAddress ?? null,
      }, { bestEffort: true });

    const filename = `resumen-ejecutivo-${slug(project.client.businessName)}-${slug(project.name, 20)}.pdf`;
    return { buffer, filename, contentType: 'application/pdf' };
  }

  /** Reporte estadístico: Madurez COSO (radar + CPO por componente + gauge). */
  async renderMadurezCosoPdf(projectId: string, userId: string, ipAddress?: string) {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { name: true, client: { select: { businessName: true } } },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const [radar, cgr, generatedBy] = await Promise.all([
      dashboardService.getRadar(projectId),
      dashboardService.getCGR(projectId),
      this._requesterName(userId),
    ]);

    const buffer = await renderMadurezCosoPdf({
      projectName: project.name,
      clientName: project.client.businessName,
      generatedBy,
      generatedAt: new Date(),
      cpoProject: cgr.cpoProject,
      nivelProject: cgr.nivelProject,
      radar: radar
        .filter((r) => r.score !== null)
        .map((r) => ({ name: r.componentName, score: r.score as number })),
      byComponent: cgr.byComponent ?? [],
    });

    await writeAuditLog({ userId, action: 'EXPORT', entityType: 'Report', entityId: projectId, newValues: { reportType: 'madurez-coso-pdf', projectId }, ipAddress: ipAddress ?? null }, { bestEffort: true });
    const filename = `madurez-coso-${slug(project.client.businessName)}-${slug(project.name, 20)}.pdf`;
    return { buffer, filename, contentType: 'application/pdf' };
  }

  /** Reporte estadístico: Mapa de Riesgos (heatmap P×I + distribución por nivel). */
  async renderMapaRiesgosPdf(projectId: string, userId: string, ipAddress?: string) {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { name: true, client: { select: { businessName: true } } },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const [matrix, generatedBy] = await Promise.all([
      riskRepository.matrixSummary(projectId),
      this._requesterName(userId),
    ]);

    const buffer = await renderMapaRiesgosPdf({
      projectName: project.name,
      clientName: project.client.businessName,
      generatedBy,
      generatedAt: new Date(),
      matrix,
    });

    await writeAuditLog({ userId, action: 'EXPORT', entityType: 'Report', entityId: projectId, newValues: { reportType: 'mapa-riesgos-pdf', projectId }, ipAddress: ipAddress ?? null }, { bestEffort: true });
    const filename = `mapa-riesgos-${slug(project.client.businessName)}-${slug(project.name, 20)}.pdf`;
    return { buffer, filename, contentType: 'application/pdf' };
  }

  private async _projectMeta(projectId: string) {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { name: true, client: { select: { businessName: true } } },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');
    return project;
  }

  /** Nombre del usuario que solicita el reporte (control documental "Emitido por"). */
  private async _requesterName(userId: string): Promise<string> {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { fullName: true, email: true } });
    return u ? u.fullName || u.email : 'Sistema';
  }

  /**
   * EXPORT es un evento de lectura: el documento ya se generó, así que un fallo al
   * auditar se loguea (bestEffort) sin perder la respuesta. Las MUTACIONES nunca usan bestEffort.
   */
  private async _exportLog(userId: string, projectId: string, reportType: string, ip?: string) {
    await writeAuditLog({ userId, action: 'EXPORT', entityType: 'Report', entityId: projectId, newValues: { reportType, projectId }, ipAddress: ip ?? null }, { bestEffort: true });
  }

  /** Reporte estadístico: Tablero KRI. */
  async renderTableroKriPdf(projectId: string, userId: string, ip?: string) {
    const project = await this._projectMeta(projectId);
    const [counts, kris, generatedBy] = await Promise.all([
      kriRepository.getStatusCounts(projectId),
      kriRepository.findAll({ projectId, limit: 100 }),
      this._requesterName(userId),
    ]);
    const buffer = await renderTableroKriPdf({
      projectName: project.name, clientName: project.client.businessName, generatedBy, generatedAt: new Date(),
      counts,
      kris: kris.items.map((k: { name: string; latestMeasurement?: { status?: string | null; value?: number | null } | null }) => ({
        name: k.name, status: k.latestMeasurement?.status ?? 'SIN_MEDICION', value: k.latestMeasurement?.value ?? null,
      })),
    });
    await this._exportLog(userId, projectId, 'tablero-kri-pdf', ip);
    return { buffer, filename: `tablero-kri-${slug(project.client.businessName)}-${slug(project.name, 20)}.pdf`, contentType: 'application/pdf' };
  }

  /** Reporte estadístico: Deficiencias CGR. */
  async renderDeficienciasCgrPdf(projectId: string, userId: string, ip?: string) {
    const project = await this._projectMeta(projectId);
    const [cgr, generatedBy] = await Promise.all([dashboardService.getCGR(projectId), this._requesterName(userId)]);
    const buffer = await renderDeficienciasCgrPdf({
      projectName: project.name, clientName: project.client.businessName, generatedBy, generatedAt: new Date(),
      total: cgr.deficiencies.total,
      significatividad: cgr.deficiencies.significatividad,
      tipoDeficiencia: cgr.deficiencies.tipoDeficiencia,
      byComponent: (cgr.byComponent ?? []).map((c) => ({ name: c.name, deficiencies: c.deficiencies })),
    });
    await this._exportLog(userId, projectId, 'deficiencias-cgr-pdf', ip);
    return { buffer, filename: `deficiencias-cgr-${slug(project.client.businessName)}-${slug(project.name, 20)}.pdf`, contentType: 'application/pdf' };
  }

  /** Reporte estadístico: Comparativo de Portafolio (multi-proyecto). */
  async renderComparativoPortafolioPdf(projectIds: string[], userId: string, ip?: string) {
    const cgrs = await Promise.all(
      projectIds.map(async (id) => {
        const meta = await prisma.auditProject.findFirst({ where: { id, deletedAt: null }, select: { name: true } });
        if (!meta) return null;
        const cgr = await dashboardService.getCGR(id);
        return { id, name: meta.name, cgr };
      }),
    );
    const valid = cgrs.filter((x): x is NonNullable<typeof x> => x !== null);

    const componentNames = Array.from(new Set(valid.flatMap((v) => (v.cgr.byComponent ?? []).map((c) => c.name))));
    const heatmap: Array<[number, number, number]> = [];
    valid.forEach((v, pIdx) => {
      for (const c of v.cgr.byComponent ?? []) {
        const cIdx = componentNames.indexOf(c.name);
        if (cIdx >= 0) heatmap.push([cIdx, pIdx, Math.round(c.cpo * 100)]);
      }
    });

    const buffer = await renderComparativoPortafolioPdf({
      generatedBy: await this._requesterName(userId),
      generatedAt: new Date(),
      projects: valid.map((v) => ({ name: v.name, cpo: v.cgr.cpoProject, nivel: v.cgr.nivelProject })),
      componentLabels: componentNames,
      projectLabels: valid.map((v) => v.name),
      heatmap,
    });
    await writeAuditLog({ userId, action: 'EXPORT', entityType: 'Report', entityId: projectIds[0] ?? 'portfolio', newValues: { reportType: 'comparativo-portafolio-pdf', projectIds }, ipAddress: ip ?? null }, { bestEffort: true });
    return { buffer, filename: `comparativo-portafolio-${new Date().toISOString().slice(0, 10)}.pdf`, contentType: 'application/pdf' };
  }

  /** Reporte estadístico: Evolución histórica del cliente. */
  async renderEvolucionClientePdf(clientId: string, userId: string, ip?: string) {
    const metrics = await clientService.getMetrics(clientId);
    const client = await prisma.client.findFirst({ where: { id: clientId, deletedAt: null }, select: { businessName: true } });
    if (!client) throw AppError.notFound('Empresa no encontrada');
    const buffer = await renderEvolucionClientePdf({
      clientName: client.businessName, generatedBy: await this._requesterName(userId), generatedAt: new Date(),
      avgCpo: metrics.avgCpo,
      perProject: metrics.perProject.map((p) => ({ name: p.name, date: p.date, cpo: p.cpo, nivel: p.nivel })),
    });
    await writeAuditLog({ userId, action: 'EXPORT', entityType: 'Report', entityId: clientId, newValues: { reportType: 'evolucion-cliente-pdf', clientId }, ipAddress: ip ?? null }, { bestEffort: true });
    return { buffer, filename: `evolucion-${slug(client.businessName)}.pdf`, contentType: 'application/pdf' };
  }

  /** Reporte estadístico: Ejecutivo Visual (one-pager). */
  async renderEjecutivoVisualPdf(projectId: string, userId: string, ip?: string) {
    const project = await this._projectMeta(projectId);
    const [cgr, radar, generatedBy] = await Promise.all([
      dashboardService.getCGR(projectId),
      dashboardService.getRadar(projectId),
      this._requesterName(userId),
    ]);
    const buffer = await renderEjecutivoVisualPdf({
      projectName: project.name, clientName: project.client.businessName, generatedBy, generatedAt: new Date(),
      cpoProject: cgr.cpoProject, nivelProject: cgr.nivelProject,
      radar: radar.filter((r) => r.score !== null).map((r) => ({ name: r.componentName, score: r.score as number })),
      significatividad: cgr.deficiencies.significatividad,
      totalDeficiencias: cgr.deficiencies.total,
    });
    await this._exportLog(userId, projectId, 'ejecutivo-visual-pdf', ip);
    return { buffer, filename: `ejecutivo-visual-${slug(project.client.businessName)}-${slug(project.name, 20)}.pdf`, contentType: 'application/pdf' };
  }

  /** Reporte estadístico: Cobertura y Avance. */
  async renderCoberturaAvancePdf(projectId: string, userId: string, ip?: string) {
    const project = await this._projectMeta(projectId);
    const [cgr, summary, generatedBy] = await Promise.all([
      dashboardService.getCGR(projectId),
      dashboardService.getSummary(projectId),
      this._requesterName(userId),
    ]);
    const buffer = await renderCoberturaAvancePdf({
      projectName: project.name, clientName: project.client.businessName, generatedBy, generatedAt: new Date(),
      reportFunnel: cgr.reportFunnel,
      instancesByStatus: summary.instances.byStatus,
      progressPct: summary.instances.progressPct,
    });
    await this._exportLog(userId, projectId, 'cobertura-avance-pdf', ip);
    return { buffer, filename: `cobertura-avance-${slug(project.client.businessName)}-${slug(project.name, 20)}.pdf`, contentType: 'application/pdf' };
  }

  /** Firmante: requester si tiene registro profesional; sino el gerente del proyecto. */
  private async _cgrSigner(managerId: string, userId: string) {
    const [manager, requester] = await Promise.all([
      prisma.user.findUnique({
        where: { id: managerId },
        select: { fullName: true, email: true, role: true, professionalLicense: true },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { fullName: true, email: true, role: true, professionalLicense: true },
      }),
    ]);
    const signer = requester?.professionalLicense ? requester : manager ?? requester;
    return {
      auditorName: signer ? signer.fullName || signer.email : 'Auditor Gubernamental',
      auditorRole: signer?.role ?? 'AUDITOR',
      auditorLicense: signer?.professionalLicense ?? null,
    };
  }

  /** N° de informe determinístico por proyecto y gestión (mismo en cada regeneración). */
  private _cgrReportNumber(kind: 'EJEC' | 'ANAL', projectId: string, fecha: Date): string {
    return `DCL/INF-${kind}/${fecha.getFullYear()}-${projectId.slice(0, 8).toUpperCase()}`;
  }

  /**
   * Deficiencias activas del proyecto en el orden de los informes CGR:
   * significatividad → cuestionario/componente → factor → número H#.
   * La significatividad se toma del CPO VIGENTE del componente (Tabla Nº 6) para que
   * coincida con el cuadro de resultados; si el componente no tiene CPO, la persistida.
   */
  private async _cgrDeficiencies(projectId: string, pci: ProjectCpoResult, userId: string) {
    await renumerarDeficiencias(projectId, userId);
    const rows = await deficiencyRepository.findByProject(projectId);
    const sigByComponent = new Map<string, string>();
    for (const f of pci.forms) {
      if (!f.significatividad) continue;
      for (const cid of f.componentIds) sigByComponent.set(cid, f.significatividad);
    }
    const SIG_ORDER: Record<string, number> = { MUY_SIGNIFICATIVAS: 0, SIGNIFICATIVAS: 1, NO_SIGNIFICATIVAS: 2 };
    return rows
      .map((d) => {
        const formCode = normalizeFormCode(d.instance?.template?.formCode);
        return {
          ...d,
          formCode,
          componentLabel: CGR_FORM_COMPONENT[formCode] ?? d.component?.name ?? '—',
          sigEfectiva: sigByComponent.get(d.componentId) ?? String(d.significatividad),
        };
      })
      .sort(
        (a, b) =>
          (SIG_ORDER[a.sigEfectiva] ?? 9) - (SIG_ORDER[b.sigEfectiva] ?? 9) ||
          a.formCode.localeCompare(b.formCode) ||
          (a.factor?.orderIndex ?? 0) - (b.factor?.orderIndex ?? 0) ||
          (a.factor?.name ?? '').localeCompare(b.factor?.name ?? '') ||
          (a.numero ?? 1e9) - (b.numero ?? 1e9),
      );
  }

  /**
   * Informe Ejecutivo sobre la Evaluación del PCI — G/CE-018 v2 §7.2.1.
   * CPO del PCI con `computeProjectCPO` (misma función que el dashboard CGR):
   * diagnósticos vigentes, instancias no eliminadas, componentes sin datos excluidos.
   */
  async renderCGRExecutivePdf(
    projectId: string,
    userId: string,
    ipAddress?: string,
  ): Promise<ReportOutput> {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: {
        id: true,
        name: true,
        evaluationPeriodStart: true,
        evaluationPeriodEnd: true,
        scope: true,
        managerId: true,
        strengths: true,
        paragraphEmphasis: true,
        fechaCorte: true,
        origenOrden: true,
        categoriasObjetivos: true,
        informesResponsabilidad: true,
        client: { select: { businessName: true, contactPerson: true } },
      },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const pci = await loadProjectCPO(projectId);
    if (pci.n === 0) {
      throw AppError.badRequest(
        'Ningún cuestionario G/CE-018 v2 del proyecto tiene un diagnóstico vigente con controles calificables. Ejecute el diagnóstico de al menos un cuestionario.',
      );
    }

    const [signer, fecha, defs, samplings] = await Promise.all([
      this._cgrSigner(project.managerId, userId),
      resolveFechaEmision(projectId),
      this._cgrDeficiencies(projectId, pci, userId),
      samplingRepository.findByProject(projectId),
    ]);

    const qIds = [...new Set(samplings.map((s) => s.mainQuestionId).filter((x): x is string => !!x))];
    const questions = qIds.length
      ? await prisma.mainQuestion.findMany({ where: { id: { in: qIds } }, select: { id: true, numero: true, text: true } })
      : [];
    const qById = new Map(questions.map((q) => [q.id, q]));
    const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    const muestreos: CGRExecutiveSampling[] = samplings.map((s) => {
      const formCode = normalizeFormCode(s.instance.template.formCode);
      const q = s.mainQuestionId ? qById.get(s.mainQuestionId) : undefined;
      return {
        formCode,
        componentName: CGR_FORM_COMPONENT[formCode] ?? s.instance.template.name,
        type: String(s.type),
        universo: s.universo,
        muestra: s.muestra,
        confianza: num(s.confianza),
        riesgoAceptacion: num(s.riesgoAceptacion),
        errorTolerable: num(s.errorTolerable),
        desvioEsperado: num(s.desvioEsperado),
        numeroDesvios: s.numeroDesvios ?? null,
        desvioMuestra: num(s.desvioMuestra),
        limiteSuperior: num(s.limiteSuperior),
        conclusion: s.conclusion ?? null,
        metodologia: s.metodologia,
        control: q ? (q.numero ?? q.text.slice(0, 80)) : null,
      };
    });

    const deficiencias: CGRExecutiveDeficiency[] = defs.map((d) => ({
      numero: d.numero ?? null,
      titulo: d.titulo,
      formCode: d.formCode,
      componentName: d.componentLabel,
      factorName: d.factor?.name ?? null,
      deficiencyType: String(d.deficiencyType),
      significatividad: d.sigEfectiva,
    }));

    const fechaCorteRegistrada = !!project.fechaCorte;
    const reportNumber = this._cgrReportNumber('EJEC', projectId, fecha.fecha);
    const questionnaireCodes = [...new Set(pci.forms.map((f) => f.formCode))].sort();

    const rendererInput: CGRExecutiveInput = {
      projectName: project.name,
      clientName: project.client.businessName,
      evaluationPeriodStart: project.evaluationPeriodStart,
      evaluationPeriodEnd: project.evaluationPeriodEnd,
      fechaCorte: project.fechaCorte ?? project.evaluationPeriodEnd,
      fechaCorteRegistrada,
      fechaEmision: fecha.fecha,
      fechaEmisionDefinitiva: fecha.definitiva,
      fechaEmisionNota: fecha.nota,
      generatedAt: new Date(),
      reportNumber,
      destinatarioRole: 'Máxima Autoridad Ejecutiva',
      destinatarioName: project.client.contactPerson ?? null,
      origenOrden: project.origenOrden ?? null,
      alcance: project.scope ?? null,
      categoriasObjetivos: project.categoriasObjetivos ?? [],
      questionnaireCodes,
      muestreos,
      pci,
      deficiencias,
      strengths: project.strengths ?? [],
      paragraphEmphasis: project.paragraphEmphasis ?? null,
      informesResponsabilidad: project.informesResponsabilidad ?? [],
      ...signer,
    };

    const buffer = await renderCGRExecutivePdf(rendererInput);

    await writeAuditLog({
      userId,
      action: 'EXPORT',
      entityType: 'Report',
      entityId: projectId,
      newValues: {
        reportType: 'cgr-executive-pdf',
        projectId,
        reportNumber,
        cpoPci: pci.cpo,
        nivelPci: pci.nivel,
        completo: pci.completo,
        componentesEvaluados: pci.n,
        deficienciesCount: deficiencias.length,
        fechaEmision: fecha.fecha.toISOString(),
      },
      ipAddress: ipAddress ?? null,
    }, { bestEffort: true });

    const filename = `informe-ejecutivo-cgr-${slug(project.client.businessName)}-${slug(project.name, 20)}.pdf`;
    return { buffer, filename, contentType: 'application/pdf' };
  }

  /**
   * Informe Analítico sobre las Deficiencias de Control Interno — G/CE-018 v2 §7.2.2.
   * Numeración correlativa H#/R# por proyecto (Tabla Nº 7); fecha = Informe Ejecutivo.
   */
  async renderCGRAnalyticalPdf(
    projectId: string,
    userId: string,
    ipAddress?: string,
  ): Promise<ReportOutput> {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: {
        id: true,
        name: true,
        evaluationPeriodStart: true,
        evaluationPeriodEnd: true,
        managerId: true,
        client: { select: { businessName: true, contactPerson: true } },
      },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const pci = await loadProjectCPO(projectId);
    const [signer, fecha, defs] = await Promise.all([
      this._cgrSigner(project.managerId, userId),
      resolveFechaEmision(projectId),
      this._cgrDeficiencies(projectId, pci, userId),
    ]);
    if (defs.length === 0) {
      throw AppError.badRequest(
        'El proyecto no tiene deficiencias documentadas. Auto-puebla desde las instancias o créalas manualmente.',
      );
    }

    const detailed: CGRDeficiencyDetail[] = defs.map((d) => ({
      id: d.id,
      numero: d.numero ?? null,
      formCode: d.formCode,
      componentName: d.componentLabel,
      factorName: d.factor?.name ?? null,
      deficiencyType: String(d.deficiencyType),
      significatividad: d.sigEfectiva,
      titulo: d.titulo,
      condicion: d.condicion,
      criterio: d.criterio,
      causa: d.causa,
      efecto: d.efecto,
      recomendacion: d.recomendacion ?? null,
      comentariosResponsables: d.comentariosResponsables ?? null,
      opinionResponsables: d.opinionResponsables ?? null,
      recomendacionAceptada: d.recomendacionAceptada ?? null,
      fechaImplantacion: d.fechaImplantacion ?? null,
    }));

    const reportNumber = this._cgrReportNumber('ANAL', projectId, fecha.fecha);
    const rendererInput: CGRAnalyticalInput = {
      projectName: project.name,
      clientName: project.client.businessName,
      evaluationPeriodStart: project.evaluationPeriodStart,
      evaluationPeriodEnd: project.evaluationPeriodEnd,
      fechaEmision: fecha.fecha,
      fechaEmisionDefinitiva: fecha.definitiva,
      fechaEmisionNota: fecha.nota,
      generatedAt: new Date(),
      reportNumber,
      reportNumberEjecutivo: this._cgrReportNumber('EJEC', projectId, fecha.fecha),
      destinatarioRole: 'Máxima Autoridad Ejecutiva',
      destinatarioName: project.client.contactPerson ?? null,
      deficiencies: detailed,
      ...signer,
    };

    const buffer = await renderCGRAnalyticalPdf(rendererInput);

    await writeAuditLog({
      userId,
      action: 'EXPORT',
      entityType: 'Report',
      entityId: projectId,
      newValues: {
        reportType: 'cgr-analytical-pdf',
        projectId,
        reportNumber,
        deficienciesCount: detailed.length,
        fechaEmision: fecha.fecha.toISOString(),
      },
      ipAddress: ipAddress ?? null,
    }, { bestEffort: true });

    const filename = `informe-analitico-cgr-${slug(project.client.businessName)}-${slug(project.name, 20)}.pdf`;
    return { buffer, filename, contentType: 'application/pdf' };
  }

  /** Orden de cuestionario: formulario → componente → factor → control. */
  private _questionOrder() {
    return [
      { instance: { template: { formCode: 'asc' as const } } },
      { mainQuestion: { factor: { component: { orderIndex: 'asc' as const } } } },
      { mainQuestion: { factor: { orderIndex: 'asc' as const } } },
      { mainQuestion: { orderIndex: 'asc' as const } },
    ];
  }

  /**
   * "Planilla de Deficiencias en el Diseño de los controles" (G/CE-018 v2 §5.16.2 c, e):
   * respuestas NO de todas las instancias activas del proyecto, con Ref. P/T de diseño.
   */
  async renderPlanillaDisenio(
    projectId: string,
    userId: string,
    ipAddress?: string,
  ): Promise<ReportOutput> {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { id: true, name: true, client: { select: { businessName: true } } },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const responses = await prisma.questionResponse.findMany({
      where: {
        instance: { projectId, deletedAt: null },
        designAnswer: 'NO',
      },
      orderBy: this._questionOrder(),
      select: {
        designAnswer: true,
        workPaperRefDesign: true,
        instance: { select: { template: { select: { formCode: true } } } },
        mainQuestion: {
          select: {
            text: true,
            numero: true,
            factor: { select: { name: true, component: { select: { name: true } } } },
          },
        },
      },
      take: MAX_ITEMS_PER_REPORT,
    });

    const rows: PlanillaDisenioRow[] = responses.map((r, idx) => ({
      numero: idx + 1,
      cuestionario: normalizeFormCode(r.instance.template.formCode),
      componente: r.mainQuestion.factor.component.name,
      factor: r.mainQuestion.factor.name,
      numeroControl: r.mainQuestion.numero ?? null,
      pregunta: r.mainQuestion.text,
      diseno: r.designAnswer ?? 'NO',
      workPaperRefDesign: r.workPaperRefDesign ?? null,
    }));

    const buffer = await renderPlanillaDisenioXlsx({
      projectName: project.name,
      clientName: project.client.businessName,
      questionnaireCodes: [...new Set(rows.map((r) => r.cuestionario))].sort(),
      generatedAt: new Date(),
      rows,
    });

    await writeAuditLog({
      userId,
      action: 'EXPORT',
      entityType: 'Report',
      entityId: projectId,
      newValues: { reportType: 'planilla-disenio-xlsx', projectId, rows: rows.length },
      ipAddress: ipAddress ?? null,
    }, { bestEffort: true });

    const filename = `planilla-disenio-${slug(project.client.businessName)}-${slug(project.name, 20)}.xlsx`;
    return {
      buffer,
      filename,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  /**
   * "Planilla de Deficiencias en el Funcionamiento de los controles"
   * (G/CE-018 v2 §5.16.2 f-h y §6.6): controles con eficacia 0 (excluye N/A).
   * Umbral según la escala del cuestionario (BINARIA → 1; legacy 0-5 → configuración
   * del componente, default 3). Incluye Ref. P/T eficacia, "Hecho por" y los 4 atributos
   * de la deficiencia vinculada.
   */
  async renderPlanillaFuncionamiento(
    projectId: string,
    userId: string,
    ipAddress?: string,
  ): Promise<ReportOutput> {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { id: true, name: true, client: { select: { businessName: true } } },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const responses = await prisma.questionResponse.findMany({
      where: {
        instance: { projectId, deletedAt: null },
        designAnswer: { in: ['SI', 'NO'] },
      },
      orderBy: this._questionOrder(),
      select: {
        id: true,
        designAnswer: true,
        complianceScore: true,
        deficiencyType: true,
        complianceTests: true,
        workPaperRef: true,
        doneBy: true,
        instance: { select: { template: { select: { formCode: true, escala: true } } } },
        mainQuestion: {
          select: {
            text: true,
            numero: true,
            factor: { select: { name: true, component: { select: { id: true, name: true } } } },
          },
        },
      },
      take: MAX_ITEMS_PER_REPORT,
    });

    // Umbral por componente (solo relevante para escalas legacy 0-5)
    const compIds = [...new Set(responses.map((r) => r.mainQuestion.factor.component.id))];
    const configs = compIds.length
      ? await prisma.fuzzyEngineConfig.findMany({
          where: { componentId: { in: compIds } },
          select: { componentId: true, cgrBinaryThreshold: true },
        })
      : [];
    const thrByComp = new Map(configs.map((c) => [c.componentId, c.cgrBinaryThreshold]));

    const failing = responses.filter((r) => {
      const thr = thresholdForEscala(r.instance.template.escala, thrByComp.get(r.mainQuestion.factor.component.id));
      return deriveBinary(r.complianceScore, thr) === 0;
    });

    const defs = failing.length
      ? await prisma.controlDeficiency.findMany({
          where: { deletedAt: null, responseId: { in: failing.map((r) => r.id) } },
          orderBy: { createdAt: 'asc' },
          select: { responseId: true, numero: true, condicion: true, criterio: true, causa: true, efecto: true },
        })
      : [];
    const defByResp = new Map<string, (typeof defs)[number]>();
    for (const d of defs) if (d.responseId && !defByResp.has(d.responseId)) defByResp.set(d.responseId, d);

    const rows: PlanillaFuncRow[] = failing.map((r, idx) => {
      const ct = (r.complianceTests ?? null) as
        | { aplicaron?: string; comoSeLlevaron?: string; quienRealizo?: string }
        | null;
      const parts: string[] = [];
      if (ct?.aplicaron) parts.push(`¿Aplicaron?: ${ct.aplicaron}`);
      if (ct?.comoSeLlevaron) parts.push(`¿Cómo?: ${ct.comoSeLlevaron}`);
      if (ct?.quienRealizo) parts.push(`¿Quién?: ${ct.quienRealizo}`);
      const d = defByResp.get(r.id);
      return {
        numero: idx + 1,
        cuestionario: normalizeFormCode(r.instance.template.formCode),
        componente: r.mainQuestion.factor.component.name,
        factor: r.mainQuestion.factor.name,
        numeroControl: r.mainQuestion.numero ?? null,
        pregunta: r.mainQuestion.text,
        diseno: r.designAnswer ?? null,
        binaria: 0,
        workPaperRef: r.workPaperRef ?? null,
        doneBy: r.doneBy ?? null,
        pruebasAplicadas: parts.length > 0 ? parts.join(' · ') : '(Sin pruebas documentadas)',
        tipoDeficiencia: r.deficiencyType ? (TIPO_DEFICIENCIA_LABEL[r.deficiencyType] ?? r.deficiencyType) : '—',
        deficiencia: d?.numero != null ? `H${d.numero}` : null,
        condicion: d?.condicion ?? '',
        criterio: d?.criterio ?? '',
        causa: d?.causa ?? '',
        efecto: d?.efecto ?? '',
      };
    });

    const buffer = await renderPlanillaFuncionamientoXlsx({
      projectName: project.name,
      clientName: project.client.businessName,
      questionnaireCodes: [...new Set(rows.map((r) => r.cuestionario))].sort(),
      generatedAt: new Date(),
      rows,
    });

    await writeAuditLog({
      userId,
      action: 'EXPORT',
      entityType: 'Report',
      entityId: projectId,
      newValues: { reportType: 'planilla-funcionamiento-xlsx', projectId, rows: rows.length },
      ipAddress: ipAddress ?? null,
    }, { bestEffort: true });

    const filename = `planilla-funcionamiento-${slug(project.client.businessName)}-${slug(project.name, 20)}.xlsx`;
    return {
      buffer,
      filename,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  async renderConsolidatedPdf(
    projectIds: string[],
    userId: string,
    ipAddress?: string,
  ): Promise<ReportOutput> {
    if (projectIds.length === 0) {
      throw AppError.badRequest('Debe seleccionar al menos un proyecto');
    }
    if (projectIds.length > 20) {
      throw AppError.badRequest('Máximo 20 proyectos por reporte consolidado');
    }

    const blocks: ProjectBlock[] = [];
    for (const projectId of projectIds) {
      const block = await this.buildProjectBlock(projectId);
      if (block) blocks.push(block);
    }

    if (blocks.length === 0) {
      throw AppError.badRequest('Ninguno de los proyectos seleccionados está disponible');
    }

    const generator = await prisma.user.findUnique({
      where: { id: userId },
      select: { fullName: true, email: true },
    });
    const generatedByName = generator ? generator.fullName || generator.email : 'Sistema';

    const generatedAt = new Date();
    const buffer = await renderConsolidatedPdf({ generatedAt, generatedByName, projects: blocks });

    await writeAuditLog({
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: 'consolidated',
        newValues: { reportType: 'consolidated-pdf', projectIds, projectCount: blocks.length },
        ipAddress: ipAddress ?? null,
      }, { bestEffort: true });

    const stamp = generatedAt.toISOString().slice(0, 10);
    return {
      buffer,
      filename: `consolidado-${blocks.length}proyectos-${stamp}.pdf`,
      contentType: 'application/pdf',
    };
  }

  private async buildProjectBlock(projectId: string): Promise<ProjectBlock | null> {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        evaluationPeriodStart: true,
        evaluationPeriodEnd: true,
        managerId: true,
        client: { select: { businessName: true } },
      },
    });
    if (!project) return null;

    const manager = await prisma.user.findUnique({
      where: { id: project.managerId },
      select: { fullName: true, email: true },
    });
    const managerName = manager ? manager.fullName || manager.email : '—';

    const instances = await prisma.questionnaireInstance.findMany({
      where: { projectId, deletedAt: null },
      select: { id: true, status: true },
    });

    const componentMap = new Map<string, { name: string; assessments: string[]; count: number }>();
    const recommendationSet = new Set<string>();

    for (const inst of instances) {
      try {
        const diagnosis = await expertService.getLatestDiagnosis(inst.id);
        const componentResults = (diagnosis.componentResults ?? []) as Array<{ name: string; linguistic: string }>;
        for (const cr of componentResults) {
          const existing = componentMap.get(cr.name);
          if (existing) {
            existing.assessments.push(cr.linguistic);
            existing.count++;
          } else {
            componentMap.set(cr.name, { name: cr.name, assessments: [cr.linguistic], count: 1 });
          }
        }
        const recs = (diagnosis.recommendations ?? []) as string[];
        for (const r of recs) recommendationSet.add(r);
      } catch {
        // skip undiagnosed
      }
    }

    const assessmentRank: Record<string, number> = { Deficiente: 0, Aceptable: 1, Satisfactorio: 2 };
    const componentSummaries: ComponentSummary[] = [];
    for (const [, v] of componentMap) {
      const sorted = [...v.assessments].sort((a, b) => (assessmentRank[a] ?? 0) - (assessmentRank[b] ?? 0));
      componentSummaries.push({ name: v.name, overallAssessment: sorted[0] ?? 'NO_EVALUADO', instanceCount: v.count });
    }

    // groupBy para conteos agregados sin cargar todos los riesgos en memoria
    const riskGroups = await prisma.risk.groupBy({
      by: ['riskLevel'],
      where: { projectId, deletedAt: null },
      _count: { _all: true },
    });
    const riskSummary: RiskSummary = { BAJO: 0, MEDIO: 0, ALTO: 0, CRITICO: 0, total: 0 };
    for (const g of riskGroups) {
      const k = g.riskLevel as keyof RiskSummary;
      if (k !== 'total' && k in riskSummary) {
        (riskSummary as unknown as Record<string, number>)[k] = g._count._all;
        riskSummary.total += g._count._all;
      }
    }

    const kris = await kriRepository.findAll({ projectId, limit: 1000 });
    const kriSummary: KRISummary = { GREEN: 0, YELLOW: 0, RED: 0, total: kris.items.length };
    for (const k of kris.items) {
      const s = k.latestMeasurement?.status;
      if (s && s in kriSummary) {
        (kriSummary as unknown as Record<string, number>)[s]++;
      }
    }

    return {
      projectId: project.id,
      projectName: project.name,
      clientName: project.client.businessName,
      managerName,
      evaluationPeriodStart: project.evaluationPeriodStart,
      evaluationPeriodEnd: project.evaluationPeriodEnd,
      projectStatus: project.status,
      componentSummaries,
      riskSummary,
      kriSummary,
      topRecommendations: [...recommendationSet].slice(0, 5),
    };
  }

  // ── Historial de informes emitidos ──
  async listReportHistory(opts: {
    projectId?: string;
    cursor?: string;
    limit?: number;
    userId: string;
    role: string;
  }) {
    const limit = Math.min(opts.limit ?? 25, 100);
    // Tenancy: roles no globales ven informes de sus proyectos + los consolidados que ellos generaron
    const allowedIds = await accessibleProjectIds(opts.userId, opts.role);
    const scope =
      allowedIds === null
        ? {}
        : {
            OR: [
              { projectId: { in: allowedIds } },
              { projectId: null, generatedById: opts.userId },
            ],
          };
    const where = {
      ...scope,
      ...(opts.projectId ? { projectId: opts.projectId } : {}),
    };
    const args = buildCursorArgs({ cursor: opts.cursor, limit });
    const [items, totalCount] = await Promise.all([
      prisma.reportRecord.findMany({
        ...args,
        where,
        select: {
          id: true,
          projectId: true,
          type: true,
          format: true,
          fileName: true,
          sizeBytes: true,
          checksum: true,
          createdAt: true,
          generatedById: true,
        },
      }),
      prisma.reportRecord.count({ where }),
    ]);
    return buildPaginatedResult(items, limit, totalCount);
  }

  async getReportRecord(id: string, userId: string, role: string) {
    const rec = await prisma.reportRecord.findUnique({
      where: { id },
      select: {
        id: true,
        fileName: true,
        filePath: true,
        format: true,
        projectId: true,
        generatedById: true,
      },
    });
    if (!rec) throw AppError.notFound('Informe no encontrado en el historial');
    if (rec.projectId) {
      await assertProjectAccess(rec.projectId, userId, role);
    } else if (!isGlobalRole(role) && rec.generatedById !== userId) {
      throw AppError.forbidden('No tiene acceso a este informe');
    }
    return rec;
  }
}

export const reportService = new ReportService();
