import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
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
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: instanceId,
        newValues: { reportType: 'diagnosis-pdf', instanceId },
        ipAddress: ipAddress ?? null,
      },
    });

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
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: instanceId,
        newValues: { reportType: 'diagnosis-pdf-stream', instanceId },
        ipAddress: ipAddress ?? null,
      },
    });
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

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: instanceId,
        newValues: { reportType: 'responses-xlsx', instanceId },
        ipAddress: ipAddress ?? null,
      },
    });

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

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: projectId,
        newValues: { reportType: 'risks-xlsx', projectId, riskCount: riskRows.length },
        ipAddress: ipAddress ?? null,
      },
    });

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

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: projectId,
        newValues: { reportType: 'executive-summary-pdf', projectId },
        ipAddress: ipAddress ?? null,
      },
    });

    const filename = `resumen-ejecutivo-${slug(project.client.businessName)}-${slug(project.name, 20)}.pdf`;
    return { buffer, filename, contentType: 'application/pdf' };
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

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'EXPORT',
        entityType: 'Report',
        entityId: 'consolidated',
        newValues: { reportType: 'consolidated-pdf', projectIds, projectCount: blocks.length },
        ipAddress: ipAddress ?? null,
      },
    });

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
}

export const reportService = new ReportService();
