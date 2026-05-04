import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { expertService } from '../expert/expert.service.js';
import { instanceService } from '../questionnaires/instance.service.js';
import { riskRepository } from '../risks/risk.repository.js';
import {
  renderDiagnosisPdf,
  type ComponentResult,
  type FactorResult,
} from './renderers/diagnosis-pdf.js';
import { renderResponsesXlsx } from './renderers/responses-xlsx.js';
import { renderRisksXlsx } from './renderers/risks-xlsx.js';

interface ReportOutput {
  buffer: Buffer;
  filename: string;
  contentType: string;
}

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
      select: { firstName: true, lastName: true, email: true },
    });

    const auditorName = auditor
      ? `${auditor.firstName ?? ''} ${auditor.lastName ?? ''}`.trim() || auditor.email
      : '—';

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

  async renderResponsesXlsx(instanceId: string, userId: string, ipAddress?: string): Promise<ReportOutput> {
    const instance = await instanceService.getInstanceDetail(instanceId);

    const auditor = await prisma.user.findUnique({
      where: { id: instance.auditorId },
      select: { firstName: true, lastName: true, email: true },
    });
    const auditorName = auditor
      ? `${auditor.firstName ?? ''} ${auditor.lastName ?? ''}`.trim() || auditor.email
      : '—';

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

    const [risksPage, matrix] = await Promise.all([
      riskRepository.findAll({ projectId, limit: 500 }),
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
          select: { id: true, firstName: true, lastName: true, email: true },
        })
      : [];
    const userById = new Map(users.map((u) => [u.id, u]));

    const riskRows = risksPage.items.map((r) => {
      const responsible = r.responsibleUserId ? userById.get(r.responsibleUserId) : null;
      const responsibleName = responsible
        ? `${responsible.firstName ?? ''} ${responsible.lastName ?? ''}`.trim() || responsible.email
        : null;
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
}

export const reportService = new ReportService();
