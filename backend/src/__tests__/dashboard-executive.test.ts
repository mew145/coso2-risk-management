import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../config/prisma.js', () => ({
  prisma: {
    auditProject: { findMany: vi.fn(), findFirst: vi.fn() },
    questionnaireInstance: { findMany: vi.fn() },
    controlDeficiency: { groupBy: vi.fn(), count: vi.fn() },
    risk: { groupBy: vi.fn() },
    kRI: { findMany: vi.fn() },
    cosoComponent: { findMany: vi.fn() },
  },
}));
vi.mock('../shared/utils/cache.js', () => ({
  cached: (_k: string, _t: number, fetcher: () => Promise<unknown>) => fetcher(),
  invalidatePattern: vi.fn(async () => 0),
  cacheKeys: { projectAllDashboard: (id: string) => `dashboard:*:${id}` },
}));

import { prisma } from '../config/prisma.js';
import { dashboardService, invalidateDashboardCache } from '../modules/dashboard/dashboard.service.js';
import { invalidatePattern } from '../shared/utils/cache.js';
import { computeProjectCPO } from '../modules/reports/cgr-project-cpo.js';

function evalOf(componentId: string, vo: number, vr: number, cpoSystem: number) {
  return {
    cpoSystem,
    nivelSystem: 'X',
    components: [{ componentId, componentName: componentId, vo, vr, cpo: vo ? vr / vo : 0, sinDatos: vo === 0, factors: [] }],
  };
}

function inst(id: string, projectId: string, formCode: string, ev: unknown) {
  return {
    id,
    projectId,
    template: { formCode, name: formCode, escala: 'BINARIA' },
    diagnoses: ev ? [{ cgrEvaluation: ev, createdAt: new Date() }] : [],
  };
}

describe('dashboard executive — CPO por proyecto vía computeProjectCPO', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.auditProject.findMany).mockResolvedValue([
      { id: 'p1', name: 'Proyecto 1', status: 'EN_CURSO', reportStage: 'PENDIENTE' },
    ] as never);
    vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ id: 'p1', name: 'Proyecto 1' } as never);
    vi.mocked(prisma.controlDeficiency.groupBy).mockResolvedValue([] as never);
    vi.mocked(prisma.controlDeficiency.count).mockResolvedValue(0 as never);
    vi.mocked(prisma.risk.groupBy).mockResolvedValue([] as never);
    vi.mocked(prisma.kRI.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.cosoComponent.findMany).mockResolvedValue([] as never);
  });

  it('usa computeProjectCPO (no promedio de cpoSystem), excluye sinDatos y expone pciCompleto/formsFaltantes', async () => {
    const instances = [
      // cpoSystem deliberadamente distinto del CPO real para detectar el promedio legacy
      inst('i1', 'p1', 'F-6209', evalOf('c1', 10, 9, 0.1)),
      inst('i2', 'p1', 'F-6210-CE18', evalOf('c2', 4, 1, 0.1)),
      inst('i3', 'p1', 'F-6211', evalOf('c3', 0, 0, 0)), // sinDatos → excluido
    ];
    vi.mocked(prisma.questionnaireInstance.findMany).mockImplementation((async (args: { where?: { projectId?: unknown } }) => {
      const pid = args?.where?.projectId as { in?: string[] } | undefined;
      return pid && typeof pid === 'object' && Array.isArray(pid.in) ? instances : [];
    }) as never);

    const exec = await dashboardService.getExecutive(null);
    const expected = computeProjectCPO(
      instances.map((i) => ({ instanceId: i.id, formCode: i.template.formCode, templateName: i.template.name, cgrEvaluation: i.diagnoses[0]?.cgrEvaluation ?? null })),
    );

    const row = exec.portfolio[0];
    expect(row.cpo).toBe(expected.cpo);
    expect(row.cpo).not.toBe(0.1);
    expect(row.nivel).toBe(expected.nivel);
    expect(row.pciCompleto).toBe(false);
    expect(row.formsFaltantes).toEqual(['F-6212', 'F-6213']);
    expect(row.formsSinDatos).toEqual(['F-6211']);
    expect(row.componentsEvaluated).toBe(2);
    expect(exec.maturity.cpoPortfolio).toBe(expected.cpo);
    expect(exec.maturity.projectsEvaluated).toBe(1);
    expect(exec.maturity.projectsPciCompleto).toBe(0);

    // La query de instancias filtra no eliminadas y diagnósticos vigentes
    const call = vi.mocked(prisma.questionnaireInstance.findMany).mock.calls.find(
      (c) => Array.isArray((c[0] as { where?: { projectId?: { in?: unknown } } })?.where?.projectId?.in),
    )![0] as { where: { deletedAt: unknown }; select: { diagnoses: { where: unknown } } };
    expect(call.where.deletedAt).toBeNull();
    expect(call.select.diagnoses.where).toEqual({ supersededAt: null });
  });

  it('proyecto sin diagnósticos → cpo null, NO_EVALUADO, faltan los 5 formularios', async () => {
    vi.mocked(prisma.questionnaireInstance.findMany).mockResolvedValue([] as never);
    const exec = await dashboardService.getExecutive(null);
    expect(exec.portfolio[0].cpo).toBeNull();
    expect(exec.portfolio[0].nivel).toBe('NO_EVALUADO');
    expect(exec.portfolio[0].formsFaltantes).toHaveLength(5);
    expect(exec.maturity.cpoPortfolio).toBeNull();
  });

  it('invalidateDashboardCache borra caches del proyecto y del portafolio', async () => {
    await invalidateDashboardCache('p1');
    const patterns = vi.mocked(invalidatePattern).mock.calls.map((c) => c[0]);
    expect(patterns).toEqual(expect.arrayContaining(['dashboard:*:p1', 'dashboard:executive*', 'dashboard:maturity-trend*']));
  });
});
