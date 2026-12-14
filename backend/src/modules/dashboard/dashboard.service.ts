import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { RiskLevel } from '../../generated/prisma/client.js';
import { cached, cacheKeys, invalidatePattern } from '../../shared/utils/cache.js';
import { computeProjectCPO } from '../reports/cgr-project-cpo.js';
import { currentDiagnosisInstanceSelect, toCpoInputs } from '../reports/cgr-project-data.js';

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

// Versionado de la key: v2 = CPO por proyecto vía computeProjectCPO + pciCompleto/formsFaltantes.
// Cambiar la versión evita servir payloads cacheados con la forma anterior tras un deploy.
const EXECUTIVE_KEY = 'dashboard:executive:v2';

/**
 * Invalida las caches del dashboard afectadas por un cambio de datos CGR
 * (diagnóstico nuevo/superseded, instancia borrada/aprobada, deficiencias, riesgos, KRI...).
 * - Con `projectId`: borra las caches por proyecto (`dashboard:*:<projectId>`).
 * - Siempre: borra las agregadas de portafolio (ejecutivo + tendencia de madurez), que
 *   incluyen a todos los proyectos y alcances por usuario.
 * Best-effort: si Redis no está, solo registra warning (las caches expiran por TTL).
 */
export async function invalidateDashboardCache(projectId?: string | null): Promise<void> {
  await Promise.all([
    projectId ? invalidatePattern(cacheKeys.projectAllDashboard(projectId)) : Promise.resolve(0),
    invalidatePattern('dashboard:executive*'),
    invalidatePattern('dashboard:maturity-trend*'),
  ]);
}

export class DashboardService {
  private async requireProject(projectId: string) {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        reportStage: true,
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
        where: { projectId, deletedAt: null },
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
      where: { projectId, deletedAt: null },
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
      prisma.questionnaireInstance.findMany({ where: { projectId, deletedAt: null }, select: { id: true } }),
      prisma.risk.findMany({ where: { projectId, deletedAt: null }, select: { id: true } }),
      prisma.kRI.findMany({ where: { projectId, deletedAt: null }, select: { id: true } }),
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
        where: { projectId, status: 'OBSERVADO', deletedAt: null },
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

  // ─── CGR Dashboard (G/CE-018 v2) ────────────────────────────────────────────
  async getCGR(projectId: string) {
    return cached(cacheKeys.dashboardCgr(projectId), TTL_RADAR, () => this._loadCGR(projectId));
  }

  private async _loadCGR(projectId: string) {
    const project = await this.requireProject(projectId);

    // Instancias activas del proyecto + diagnóstico VIGENTE (supersededAt null)
    const instances = await prisma.questionnaireInstance.findMany({
      where: { projectId, deletedAt: null },
      select: currentDiagnosisInstanceSelect,
    });
    // Misma función que el Informe Ejecutivo CGR (§7.2.1): FC con n componentes evaluados,
    // formularios F-6209..F-6213, componentes sin datos excluidos.
    const pci = computeProjectCPO(toCpoInputs(instances));

    type CGREval = {
      cpoSystem: number;
      nivelSystem: string;
      components?: Array<{ componentId: string; componentName: string; cpo: number; nivel: string; sinDatos?: boolean }>;
    };

    // Detalle por instancia (informativo); el CPO del proyecto sale de computeProjectCPO
    const perInstance: Array<{ instanceId: string; formCode: string; name: string; cpoSystem: number; nivel: string }> = [];
    for (const inst of instances) {
      const ev = inst.diagnoses[0]?.cgrEvaluation as unknown as CGREval | undefined;
      if (!ev || typeof ev.cpoSystem !== 'number') continue;
      if (!(ev.components ?? []).some((c) => !c.sinDatos)) continue;
      perInstance.push({
        instanceId: inst.id,
        formCode: inst.template.formCode,
        name: inst.template.name,
        cpoSystem: ev.cpoSystem,
        nivel: ev.nivelSystem,
      });
    }
    const evaluated = perInstance.length;
    const cpoProject = pci.cpo;
    const nivelProject = pci.nivel ?? 'NO_EVALUADO';

    // Deficiencias por significatividad + por tipo
    const [bySig, byType, totalDef] = await Promise.all([
      prisma.controlDeficiency.groupBy({
        by: ['significatividad'],
        where: { instance: { projectId, deletedAt: null }, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.controlDeficiency.groupBy({
        by: ['deficiencyType'],
        where: { instance: { projectId, deletedAt: null }, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.controlDeficiency.count({
        where: { instance: { projectId, deletedAt: null }, deletedAt: null },
      }),
    ]);

    const significatividad = { MUY_SIGNIFICATIVAS: 0, SIGNIFICATIVAS: 0, NO_SIGNIFICATIVAS: 0 } as Record<string, number>;
    for (const g of bySig) significatividad[g.significatividad] = g._count._all;

    const tipoDeficiencia = { CONTROL_INEXISTENTE: 0, CONTROL_NO_DISENADO: 0, CONTROL_MAL_APLICADO: 0, NINGUNA: 0 } as Record<string, number>;
    for (const g of byType) tipoDeficiencia[g.deficiencyType] = g._count._all;

    // Funnel del ciclo de informe del proyecto
    const STAGES = ['PENDIENTE', 'EVALUACION_COMPLETA', 'INFORME_BORRADOR', 'INFORME_REVISADO', 'INFORME_FINAL', 'ENTREGADO'] as const;
    const currentStage = (project as { reportStage?: string }).reportStage ?? 'PENDIENTE';
    const currentIdx = STAGES.indexOf(currentStage as (typeof STAGES)[number]);
    const reportFunnel = STAGES.map((s, i) => ({ stage: s, reached: i <= currentIdx, current: i === currentIdx }));

    // Muestreos del proyecto
    const samplingCount = await prisma.samplingProcedure.count({
      where: { instance: { projectId, deletedAt: null }, deletedAt: null },
    });

    // ── Breakdown por componente (formulario) desde el mismo cálculo PCI ──
    const compAgg = new Map<string, { name: string; cpo: number; formCode: string }>();
    for (const f of pci.forms) {
      if (f.cpo === null) continue;
      for (const cid of f.componentIds) compAgg.set(cid, { name: f.componentName, cpo: f.cpo, formCode: f.formCode });
    }

    const defByComponent = await prisma.controlDeficiency.groupBy({
      by: ['componentId'],
      where: { instance: { projectId, deletedAt: null }, deletedAt: null },
      _count: { _all: true },
    });
    const defCountByComp = new Map<string, number>();
    for (const g of defByComponent) if (g.componentId) defCountByComp.set(g.componentId, g._count._all);

    const byComponent = [...compAgg.entries()]
      .map(([componentId, a]) => {
        const cpo = a.cpo;
        const nivel = cpo >= 0.67 ? 'EFICAZ' : cpo >= 0.34 ? 'EFICAZ_CON_SALVEDADES' : 'INEFICAZ';
        return { componentId, name: a.name, formCode: a.formCode, cpo, nivel, deficiencies: defCountByComp.get(componentId) ?? 0 };
      })
      .sort((x, y) => x.cpo - y.cpo); // más débiles primero

    return {
      projectId: project.id,
      projectName: project.name,
      cpoProject,
      nivelProject,
      instancesEvaluated: evaluated,
      instancesTotal: instances.length,
      // Completitud del PCI (5 componentes G/CE-018 v2); si false, el CPO es parcial
      pciCompleto: pci.completo,
      componentesEvaluados: pci.n,
      formsFaltantes: [...pci.formsFaltantes, ...pci.formsSinDatos],
      perInstance,
      byComponent,
      deficiencies: { total: totalDef, significatividad, tipoDeficiencia },
      reportStage: currentStage,
      reportFunnel,
      samplingCount,
    };
  }

  /**
   * Ciclo COSO integrado — cruce por componente de las 4 dimensiones:
   * CPO/madurez (motor) · deficiencias · riesgos · KRI. Más bandera de coherencia.
   */
  async getCosoCycle(projectId: string) {
    const project = await this.requireProject(projectId);

    // 1. CPO/nivel por componente desde el último diagnóstico de cada instancia
    const instances = await prisma.questionnaireInstance.findMany({
      where: { projectId, deletedAt: null },
      select: {
        diagnoses: {
          where: { supersededAt: null },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { cgrEvaluation: true },
        },
      },
    });
    type CGREval = {
      components?: Array<{ componentId: string; componentName: string; cpo: number; nivel: string; sinDatos?: boolean }>;
    };
    const cpoByComp = new Map<string, { name: string; cpo: number; nivel: string }>();
    for (const inst of instances) {
      const ev = inst.diagnoses[0]?.cgrEvaluation as unknown as CGREval | undefined;
      for (const c of ev?.components ?? []) {
        if (c.sinDatos) continue; // componente no evaluable: no cuenta como CPO 0
        cpoByComp.set(c.componentId, { name: c.componentName, cpo: c.cpo, nivel: c.nivel });
      }
    }

    // 2. Deficiencias por componente + significatividad
    const defRows = await prisma.controlDeficiency.groupBy({
      by: ['componentId', 'significatividad'],
      where: { instance: { projectId, deletedAt: null }, deletedAt: null },
      _count: { _all: true },
    });
    // 3. Riesgos por componente + nivel
    const riskRows = await prisma.risk.groupBy({
      by: ['componentId', 'riskLevel'],
      where: { projectId, deletedAt: null },
      _count: { _all: true },
    });
    // 4. KRI por componente (último status de cada KRI)
    const kris = await prisma.kRI.findMany({
      where: { projectId, deletedAt: null },
      select: {
        componentId: true,
        history: { orderBy: { calculatedAt: 'desc' }, take: 1, select: { status: true } },
      },
    });

    // Unión de todos los componentes vistos
    const compIds = new Set<string>([
      ...cpoByComp.keys(),
      ...defRows.map((r) => r.componentId),
      ...riskRows.map((r) => r.componentId),
      ...kris.map((k) => k.componentId),
    ]);
    // Nombres faltantes (componentes sin diagnóstico)
    const names = new Map<string, string>();
    for (const [id, v] of cpoByComp) names.set(id, v.name);
    const missing = [...compIds].filter((id) => !names.has(id));
    if (missing.length) {
      const comps = await prisma.cosoComponent.findMany({
        where: { id: { in: missing } },
        select: { id: true, name: true },
      });
      for (const c of comps) names.set(c.id, c.name);
    }

    const rows = [...compIds].map((id) => {
      const cpoInfo = cpoByComp.get(id) ?? null;
      const deficiencias = { total: 0, MUY_SIGNIFICATIVAS: 0, SIGNIFICATIVAS: 0, NO_SIGNIFICATIVAS: 0 } as Record<string, number>;
      for (const r of defRows.filter((x) => x.componentId === id)) {
        deficiencias[r.significatividad] = r._count._all;
        deficiencias.total += r._count._all;
      }
      const riesgos = { total: 0, BAJO: 0, MEDIO: 0, ALTO: 0, CRITICO: 0 } as Record<string, number>;
      for (const r of riskRows.filter((x) => x.componentId === id)) {
        riesgos[r.riskLevel] = r._count._all;
        riesgos.total += r._count._all;
      }
      const kri = { total: 0, GREEN: 0, YELLOW: 0, RED: 0 } as Record<string, number>;
      for (const k of kris.filter((x) => x.componentId === id)) {
        kri.total += 1;
        const st = k.history[0]?.status;
        if (st) kri[st] += 1;
      }

      // Coherencia del ciclo: debilidad sin riesgo registrado = revisar
      const cpo = cpoInfo?.cpo ?? null;
      const debil = cpo !== null && cpo < 0.67;
      let coherencia: 'OK' | 'REVISAR' = 'OK';
      const alertas: string[] = [];
      if (debil && riesgos.total === 0) {
        coherencia = 'REVISAR';
        alertas.push('Componente débil (CPO bajo) sin riesgos registrados');
      }
      if (debil && deficiencias.total === 0) {
        coherencia = 'REVISAR';
        alertas.push('Componente débil sin deficiencias documentadas');
      }
      if (kri.RED > 0 && cpo !== null && cpo >= 0.67) {
        coherencia = 'REVISAR';
        alertas.push('KRI en crítico pese a evaluación eficaz');
      }

      return {
        componentId: id,
        componentName: names.get(id) ?? '—',
        cpo,
        nivel: cpoInfo?.nivel ?? 'NO_EVALUADO',
        deficiencias,
        riesgos,
        kri,
        coherencia,
        alertas,
      };
    });

    rows.sort((a, b) => (a.cpo ?? 1) - (b.cpo ?? 1)); // más débiles primero

    return {
      projectId: project.id,
      projectName: project.name,
      components: rows,
      resumen: {
        componentes: rows.length,
        aRevisar: rows.filter((r) => r.coherencia === 'REVISAR').length,
        riesgosTotal: rows.reduce((s, r) => s + r.riesgos.total, 0),
        deficienciasTotal: rows.reduce((s, r) => s + r.deficiencias.total, 0),
      },
    };
  }

  /**
   * Dashboard ejecutivo GLOBAL (todos los proyectos): madurez del portafolio
   * (CPO), distribuciones y panel de triage "Requiere atención".
   */
  /**
   * @param projectIds  null = alcance global (ADMIN/GERENTE); array = solo esos proyectos.
   * @param scopeKey    sufijo de cache para alcances restringidos (p.ej. userId).
   */
  async getExecutive(projectIds: string[] | null = null, scopeKey?: string) {
    const key = projectIds === null ? EXECUTIVE_KEY : `${EXECUTIVE_KEY}:u:${scopeKey ?? 'x'}`;
    return cached(key, TTL_SUMMARY, () => this._loadExecutive(projectIds));
  }

  private async _loadExecutive(projectIds: string[] | null = null) {
    const pScope = projectIds === null ? {} : { projectId: { in: projectIds } };
    const projects = await prisma.auditProject.findMany({
      where: { deletedAt: null, ...(projectIds === null ? {} : { id: { in: projectIds } }) },
      select: { id: true, name: true, status: true, reportStage: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    // CPO del PCI por proyecto: MISMA función que el Informe Ejecutivo CGR y el dashboard CGR
    // (computeProjectCPO: diagnósticos vigentes, instancias no eliminadas, sinDatos excluidos,
    // FC con n componentes evaluados). Una sola query para todo el portafolio.
    const projectInstances = projects.length
      ? await prisma.questionnaireInstance.findMany({
          where: { deletedAt: null, projectId: { in: projects.map((p) => p.id) } },
          select: { projectId: true, ...currentDiagnosisInstanceSelect },
        })
      : [];
    const instancesByProject = new Map<string, typeof projectInstances>();
    for (const inst of projectInstances) {
      const list = instancesByProject.get(inst.projectId) ?? [];
      list.push(inst);
      instancesByProject.set(inst.projectId, list);
    }

    // Ciclo por proyecto (reusa getCosoCycle) → coherencia por componente
    const portfolio: Array<{
      projectId: string; name: string; status: string; reportStage: string;
      cpo: number | null; nivel: string; componentsTotal: number; componentsIneficaz: number; aRevisar: number;
      /** true solo si los 5 formularios F-6209..F-6213 tienen diagnóstico vigente con datos */
      pciCompleto: boolean;
      /** Formularios oficiales sin instancia o sin diagnóstico vigente */
      formsFaltantes: string[];
      /** Formularios diagnosticados sin controles calificables (VO = 0) */
      formsSinDatos: string[];
      /** n = componentes del PCI evaluados (con datos) */
      componentsEvaluated: number;
    }> = [];
    const attention: Array<{ id: string; type: string; severity: 'high' | 'med'; title: string; detail: string; link: string }> = [];

    let cpoSum = 0;
    let cpoCount = 0;
    let componentsIneficazTotal = 0;
    let cicloARevisar = 0;

    for (const p of projects) {
      const cycle = await this.getCosoCycle(p.id);
      const pci = computeProjectCPO(toCpoInputs(instancesByProject.get(p.id) ?? []));
      const cpo = pci.cpo;
      const nivel = pci.nivel ?? 'NO_EVALUADO';
      const ineficaz = pci.forms.filter((f) => f.nivel === 'INEFICAZ').length;

      portfolio.push({
        projectId: p.id, name: p.name, status: p.status, reportStage: p.reportStage,
        cpo, nivel, componentsTotal: cycle.components.length, componentsIneficaz: ineficaz, aRevisar: cycle.resumen.aRevisar,
        pciCompleto: pci.completo,
        formsFaltantes: pci.formsFaltantes,
        formsSinDatos: pci.formsSinDatos,
        componentsEvaluated: pci.n,
      });

      if (cpo !== null) { cpoSum += cpo; cpoCount++; }
      componentsIneficazTotal += ineficaz;
      cicloARevisar += cycle.resumen.aRevisar;

      // Triage: incoherencias del ciclo por proyecto
      for (const c of cycle.components) {
        for (const a of c.alertas) {
          attention.push({
            id: `${p.id}-${c.componentId}-cycle`,
            type: 'CICLO',
            severity: 'med',
            title: `${p.name} · ${c.componentName}`,
            detail: a,
            link: `/projects/${p.id}`,
          });
        }
      }
    }

    // Instancias vencidas (dueDate pasado y no aprobadas)
    const overdue = await prisma.questionnaireInstance.findMany({
      where: { deletedAt: null, status: { not: 'APROBADO' }, dueDate: { lt: new Date() }, ...pScope },
      select: { id: true, projectId: true, dueDate: true, template: { select: { formCode: true } }, project: { select: { name: true } } },
      take: 20,
    });
    for (const o of overdue) {
      attention.push({
        id: `ins-${o.id}`,
        type: 'VENCIDO',
        severity: 'high',
        title: `${o.project?.name ?? 'Proyecto'} · ${o.template.formCode}`,
        detail: 'Cuestionario vencido sin aprobar',
        link: `/questionnaires/instances/${o.id}`,
      });
    }

    // KRIs en rojo (último status)
    const kris = await prisma.kRI.findMany({
      where: { deletedAt: null, isActive: true, ...pScope },
      select: { id: true, name: true, projectId: true, history: { orderBy: { calculatedAt: 'desc' }, take: 1, select: { status: true } } },
    });
    let redKris = 0, yellowKris = 0;
    for (const k of kris) {
      const st = k.history[0]?.status;
      if (st === 'RED') {
        redKris++;
        attention.push({ id: `kri-${k.id}`, type: 'KRI', severity: 'high', title: k.name, detail: 'KRI en estado crítico', link: `/kri/${k.id}` });
      } else if (st === 'YELLOW') yellowKris++;
    }

    // Deficiencias significativas sin recomendación documentada
    const defSinRec = await prisma.controlDeficiency.count({
      where: {
        deletedAt: null,
        instance: { deletedAt: null, ...pScope },
        significatividad: { in: ['MUY_SIGNIFICATIVAS', 'SIGNIFICATIVAS'] },
        OR: [{ recomendacion: null }, { recomendacion: '' }],
      },
    });
    if (defSinRec > 0) {
      attention.push({ id: 'def-sin-rec', type: 'DEFICIENCIA', severity: 'med', title: `${defSinRec} deficiencia(s) significativas sin recomendación`, detail: 'Falta documentar acción correctiva', link: '/dashboard' });
    }

    // Distribuciones globales
    const [risksByLevelRows, defMuySig] = await Promise.all([
      prisma.risk.groupBy({ by: ['riskLevel'], where: { deletedAt: null, ...pScope }, _count: { _all: true } }),
      prisma.controlDeficiency.count({
        where: { deletedAt: null, instance: { deletedAt: null, ...pScope }, significatividad: 'MUY_SIGNIFICATIVAS' },
      }),
    ]);
    const risksByLevel = { BAJO: 0, MEDIO: 0, ALTO: 0, CRITICO: 0 } as Record<string, number>;
    for (const r of risksByLevelRows) risksByLevel[r.riskLevel] = r._count._all;

    const cpoPortfolio = cpoCount > 0 ? Math.round((cpoSum / cpoCount) * 10000) / 10000 : null;
    const nivelPortfolio =
      cpoPortfolio === null ? 'NO_EVALUADO'
      : cpoPortfolio >= 0.67 ? 'EFICAZ'
      : cpoPortfolio >= 0.34 ? 'EFICAZ_CON_SALVEDADES'
      : 'INEFICAZ';

    // Orden de atención: high primero
    attention.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1));

    return {
      maturity: {
        cpoPortfolio,
        nivelPortfolio,
        projectsEvaluated: cpoCount,
        /** Proyectos evaluados con PCI completo (5 componentes); el resto es evaluación parcial */
        projectsPciCompleto: portfolio.filter((x) => x.cpo !== null && x.pciCompleto).length,
        projectsTotal: projects.length,
        componentsIneficaz: componentsIneficazTotal,
        deficienciasMuySig: defMuySig,
        cicloARevisar,
      },
      risksByLevel,
      krisByStatus: { GREEN: kris.length - redKris - yellowKris, YELLOW: yellowKris, RED: redKris },
      attention: attention.slice(0, 25),
      attentionTotal: attention.length,
      portfolio: portfolio.sort((a, b) => (a.cpo ?? 1) - (b.cpo ?? 1)),
    };
  }

  /**
   * Tendencia de madurez de control a nivel PORTAFOLIO, gestión a gestión.
   * Reusa el CPO ya persistido en `ExpertDiagnosis.cgrEvaluation.cpoSystem`
   * (misma fuente que la pestaña "Madurez histórica" del cliente) — NO recalcula
   * nada del motor. Agrupa por gestión = año de `evaluationPeriodEnd`; promedia el
   * CPO de los proyectos evaluados de esa gestión. Lectura aditiva.
   */
  async getMaturityTrend(projectIds: string[] | null = null, scopeKey?: string) {
    const key = projectIds === null ? 'dashboard:maturity-trend' : `dashboard:maturity-trend:u:${scopeKey ?? 'x'}`;
    return cached(key, TTL_SUMMARY, () => this._loadMaturityTrend(projectIds));
  }

  private async _loadMaturityTrend(projectIds: string[] | null = null) {
    const projects = await prisma.auditProject.findMany({
      where: { deletedAt: null, ...(projectIds === null ? {} : { id: { in: projectIds } }) },
      select: {
        evaluationPeriodEnd: true,
        createdAt: true,
        questionnaires: {
          where: { deletedAt: null },
          select: currentDiagnosisInstanceSelect,
        },
      },
    });

    const nivelOf = (cpo: number) =>
      cpo >= 0.67 ? 'EFICAZ' : cpo >= 0.34 ? 'EFICAZ_CON_SALVEDADES' : 'INEFICAZ';

    // Bucket por gestión (año del periodo de evaluación).
    const buckets = new Map<string, { sum: number; count: number }>();
    for (const p of projects) {
      // Mismo cálculo PCI que el Informe Ejecutivo CGR (diagnósticos vigentes)
      const pci = computeProjectCPO(toCpoInputs(p.questionnaires));
      if (pci.cpo === null) continue; // proyecto sin diagnóstico → no entra a la serie
      const cpo = pci.cpo;
      const period = String((p.evaluationPeriodEnd ?? p.createdAt).getFullYear());
      const b = buckets.get(period) ?? { sum: 0, count: 0 };
      b.sum += cpo;
      b.count += 1;
      buckets.set(period, b);
    }

    const points = Array.from(buckets.entries())
      .map(([period, b]) => {
        const cpo = Math.round((b.sum / b.count) * 10000) / 10000;
        return { period, cpo, nivel: nivelOf(cpo), projectsEvaluated: b.count };
      })
      .sort((a, b) => a.period.localeCompare(b.period));

    const last = points[points.length - 1];
    const prev = points[points.length - 2];
    const delta = last && prev ? Math.round((last.cpo - prev.cpo) * 10000) / 10000 : null;

    return {
      points,
      delta,
      latestCpo: last?.cpo ?? null,
      latestPeriod: last?.period ?? null,
    };
  }
}

export const dashboardService = new DashboardService();
