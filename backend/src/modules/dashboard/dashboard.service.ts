import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { RiskLevel } from '../../generated/prisma/client.js';
import { cached, cacheKeys } from '../../shared/utils/cache.js';

// TTLs (segundos). Dashboard cambia poco frecuentemente.
const TTL_SUMMARY = 300;   // 5 min
const TTL_RADAR = 600;     // 10 min (diagnósticos cambian raro)
const TTL_HEATMAP = 300;   // 5 min
const TTL_ACTIVITY = 60;   // 1 min (más volátil)
const TTL_ALERTS = 120;    // 2 min

type StoredComponentResult = {
  componentId: string;
  name: string;
  score: number | null;
  crispFuzzy: number;
  memberships: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  linguistic: string;
  rulesFired: number;
};

export class DashboardService {
  private async requireProject(projectId: string) {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        evaluationPeriodStart: true,
        evaluationPeriodEnd: true,
        client: { select: { id: true, businessName: true } },
      },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');
    return project;
  }

  async getSummary(projectId: string) {
    return cached(cacheKeys.dashboardSummary(projectId), TTL_SUMMARY, () => this._loadSummary(projectId));
  }

  private async _loadSummary(projectId: string) {
    const [project, instancesByStatus, risksByLevel, kris] = await Promise.all([
      this.requireProject(projectId),
      prisma.questionnaireInstance.groupBy({
        by: ['status'],
        where: { projectId },
        _count: { _all: true },
      }),
      prisma.risk.groupBy({
        by: ['riskLevel'],
        where: { projectId, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.kRI.findMany({
        where: { projectId, isActive: true, deletedAt: null },
        select: {
          id: true,
          history: {
            orderBy: { calculatedAt: 'desc' },
            take: 1,
            select: { status: true },
          },
        },
      }),
    ]);

    const instanceCounts: Record<string, number> = {};
    for (const row of instancesByStatus) {
      instanceCounts[row.status] = row._count._all;
    }
    const totalInstances = Object.values(instanceCounts).reduce((a, b) => a + b, 0);
    const approvedInstances = instanceCounts['APROBADO'] ?? 0;

    const riskCounts: Record<string, number> = { BAJO: 0, MEDIO: 0, ALTO: 0, CRITICO: 0 };
    for (const row of risksByLevel) {
      riskCounts[row.riskLevel] = row._count._all;
    }

    const kriStatuses = { GREEN: 0, YELLOW: 0, RED: 0 };
    for (const kri of kris) {
      const last = kri.history[0];
      if (last) kriStatuses[last.status]++;
    }

    return {
      project,
      instances: {
        total: totalInstances,
        byStatus: instanceCounts,
        progressPct: totalInstances > 0 ? Math.round((approvedInstances / totalInstances) * 100) : 0,
      },
      risks: {
        total: Object.values(riskCounts).reduce((a, b) => a + b, 0),
        byLevel: riskCounts,
      },
      kris: {
        total: kris.length,
        byStatus: kriStatuses,
      },
    };
  }

  async getRadar(projectId: string) {
    return cached(cacheKeys.dashboardRadar(projectId), TTL_RADAR, () => this._loadRadar(projectId));
  }

  private async _loadRadar(projectId: string) {
    await this.requireProject(projectId);

    const instances = await prisma.questionnaireInstance.findMany({
      where: { projectId },
      select: {
        diagnoses: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { componentResults: true },
        },
      },
    });

    // Average component scores across all diagnosed instances
    const acc: Record<string, { total: number; count: number; name: string }> = {};
    for (const inst of instances) {
      const diag = inst.diagnoses[0];
      if (!diag) continue;
      const results = diag.componentResults as StoredComponentResult[];
      for (const cr of results) {
        if (!acc[cr.componentId]) {
          acc[cr.componentId] = { total: 0, count: 0, name: cr.name };
        }
        acc[cr.componentId]!.total += cr.crispFuzzy;
        acc[cr.componentId]!.count++;
      }
    }

    return Object.entries(acc).map(([componentId, v]) => ({
      componentId,
      componentName: v.name,
      score: v.count > 0 ? Math.round((v.total / v.count) * 1000) / 1000 : null,
    }));
  }

  async getHeatmap(projectId: string) {
    return cached(cacheKeys.dashboardHeatmap(projectId), TTL_HEATMAP, () => this._loadHeatmap(projectId));
  }

  private async _loadHeatmap(projectId: string) {
    await this.requireProject(projectId);

    const risks = await prisma.risk.findMany({
      where: { projectId, deletedAt: null },
      select: {
        id: true,
        description: true,
        probability: true,
        impact: true,
        riskLevel: true,
        component: { select: { name: true } },
      },
    });

    // 5×5 grid indexed [probability-1][impact-1]
    const grid: Array<Array<{ count: number; riskIds: string[] }>> = Array.from(
      { length: 5 },
      () => Array.from({ length: 5 }, () => ({ count: 0, riskIds: [] })),
    );

    for (const risk of risks) {
      const row = Math.max(0, Math.min(4, risk.probability - 1));
      const col = Math.max(0, Math.min(4, risk.impact - 1));
      grid[row]![col]!.count++;
      grid[row]![col]!.riskIds.push(risk.id);
    }

    return {
      grid,
      risks: risks.map((r) => ({
        id: r.id,
        description: r.description,
        probability: r.probability,
        impact: r.impact,
        riskLevel: r.riskLevel,
        componentName: r.component.name,
      })),
    };
  }

  async getActivity(projectId: string) {
    return cached(cacheKeys.dashboardActivity(projectId), TTL_ACTIVITY, () => this._loadActivity(projectId));
  }

  private async _loadActivity(projectId: string) {
    await this.requireProject(projectId);

    const [instanceIds, riskIds, kriIds] = await Promise.all([
      prisma.questionnaireInstance.findMany({ where: { projectId }, select: { id: true } }),
      prisma.risk.findMany({ where: { projectId, deletedAt: null }, select: { id: true } }),
      prisma.kRI.findMany({ where: { projectId }, select: { id: true } }),
    ]);

    const entityIds = [
      ...instanceIds.map((i) => i.id),
      ...riskIds.map((r) => r.id),
      ...kriIds.map((k) => k.id),
    ];

    const [auditLogs, transitions] = await Promise.all([
      entityIds.length > 0
        ? prisma.auditLog.findMany({
            where: { entityId: { in: entityIds } },
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: {
              id: true,
              action: true,
              entityType: true,
              entityId: true,
              createdAt: true,
              user: { select: { fullName: true } },
            },
          })
        : [],
      prisma.workflowTransition.findMany({
        where: { projectId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          fromStatus: true,
          toStatus: true,
          comment: true,
          createdAt: true,
          user: { select: { fullName: true } },
        },
      }),
    ]);

    return { auditLogs, transitions };
  }

  async getAlerts(projectId: string) {
    return cached(cacheKeys.dashboardAlerts(projectId), TTL_ALERTS, () => this._loadAlerts(projectId));
  }

  private async _loadAlerts(projectId: string) {
    await this.requireProject(projectId);

    const [criticalRisks, krisWithHistory, observedInstances] = await Promise.all([
      prisma.risk.findMany({
        where: {
          projectId,
          deletedAt: null,
          riskLevel: { in: [RiskLevel.CRITICO, RiskLevel.ALTO] },
        },
        select: {
          id: true,
          description: true,
          riskLevel: true,
          component: { select: { name: true } },
        },
        orderBy: { riskLevel: 'desc' },
      }),
      prisma.kRI.findMany({
        where: { projectId, isActive: true, deletedAt: null },
        select: {
          id: true,
          name: true,
          history: {
            orderBy: { calculatedAt: 'desc' },
            take: 1,
            select: { status: true, value: true, calculatedAt: true },
          },
        },
      }),
      prisma.questionnaireInstance.findMany({
        where: { projectId, status: 'OBSERVADO' },
        select: {
          id: true,
          template: { select: { name: true } },
        },
      }),
    ]);

    const alerts: Array<{
      type: string;
      severity: 'critical' | 'warning';
      message: string;
      entityId: string;
    }> = [];

    for (const risk of criticalRisks) {
      alerts.push({
        type: 'RIESGO',
        severity: risk.riskLevel === RiskLevel.CRITICO ? 'critical' : 'warning',
        message: `Riesgo ${risk.riskLevel} en ${risk.component.name}: ${risk.description}`,
        entityId: risk.id,
      });
    }

    for (const kri of krisWithHistory) {
      if (kri.history[0]?.status === 'RED') {
        alerts.push({
          type: 'KRI',
          severity: 'critical',
          message: `KRI en ROJO: ${kri.name}`,
          entityId: kri.id,
        });
      }
    }

    for (const inst of observedInstances) {
      alerts.push({
        type: 'INSTANCIA',
        severity: 'warning',
        message: `Instancia observada: ${inst.template.name}`,
        entityId: inst.id,
      });
    }

    return alerts;
  }
}

export const dashboardService = new DashboardService();
