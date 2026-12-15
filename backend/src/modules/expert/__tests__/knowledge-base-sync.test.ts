import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));

import { writeAuditLog } from '../../../shared/utils/audit.js';
import { syncKnowledgeBase } from '../knowledge-base-sync.js';
import { MF_TABLA4, REGLAS_GCE018, RECOMENDACIONES_GCE018 } from '../engine/knowledge-base/gce018.js';

/** Prisma en memoria mínimo para la sincronización (los tx.* comparten los mismos mocks). */
function makePrisma(state: { rules: Record<string, unknown>[]; recs?: Record<string, unknown>[]; factorMFs?: Record<string, unknown>[]; audit?: { entityType: string; entityId: string }[] }) {
  const m = {
    factor: { findMany: vi.fn().mockResolvedValue([{ id: 'f1', children: [] }]) },
    cosoComponent: { findMany: vi.fn().mockResolvedValue([{ id: 'c1' }]) },
    membershipFunctionConfig: {
      findMany: vi.fn().mockResolvedValue(state.factorMFs ?? []),
      createMany: vi.fn(),
      update: vi.fn(),
    },
    componentOutputMF: { findMany: vi.fn().mockResolvedValue([]), createMany: vi.fn(), update: vi.fn() },
    fuzzyRule: {
      findMany: vi.fn().mockImplementation((args: { where: { code: unknown } }) =>
        Promise.resolve(args.where.code === null ? [] : state.rules)),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    recommendationRule: { findMany: vi.fn().mockResolvedValue(state.recs ?? []), createMany: vi.fn(), update: vi.fn() },
    auditLog: { findMany: vi.fn().mockResolvedValue(state.audit ?? []) },
    user: { findFirst: vi.fn().mockResolvedValue({ id: 'admin-1' }) },
    $transaction: vi.fn(),
  };
  m.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(m));
  return m;
}

const kbRow = (code: string, over: Record<string, unknown> = {}) => {
  const r = REGLAS_GCE018.find((x) => x.code === code)!;
  return {
    id: `id-${code}`, code, componentId: null, scope: r.scope, source: r.source, antecedents: r.antecedent,
    consequent: { linguisticValue: r.consequent }, weight: r.weight, isActive: true, adminOverride: false, ...over,
  };
};

describe('syncKnowledgeBase', () => {
  beforeEach(() => vi.clearAllMocks());

  it('respeta las reglas con adminOverride = true (no las pisa ni reactiva) y las reporta', async () => {
    const rules = REGLAS_GCE018.map((r) => kbRow(r.code));
    rules[0] = kbRow('GCE-T4-01', { isActive: false, weight: 0.3, adminOverride: true });
    rules.push({ ...kbRow('GCE-T4-01'), id: 'id-ac', code: 'GCE-AC-01', isActive: true, adminOverride: true });
    const prisma = makePrisma({ rules });

    const res = await syncKnowledgeBase(prisma as never, { userId: 'u1' });

    const updatedIds = prisma.fuzzyRule.update.mock.calls.map((c) => (c[0] as { where: { id: string } }).where.id);
    expect(updatedIds).not.toContain('id-GCE-T4-01');
    expect(res.respetadas.reglas).toEqual(expect.arrayContaining(['GCE-T4-01', 'GCE-AC-01']));
    expect(res.cambios.reglasRetiradasDesactivadas).not.toContain('GCE-AC-01');
    expect(res.cambios.reglasActualizadas).toEqual([]);
  });

  it('actualiza una regla sin override que difiere de la base y crea las faltantes', async () => {
    const rules = [kbRow('GCE-T4-01', { weight: 0.5 })];
    const prisma = makePrisma({ rules });
    const res = await syncKnowledgeBase(prisma as never, { userId: 'u1' });
    expect(res.cambios.reglasActualizadas).toEqual(['GCE-T4-01']);
    expect(res.cambios.reglasCreadas).toHaveLength(REGLAS_GCE018.length - 1);
  });

  it('respeta MFs y recomendaciones ajustadas por el ADMIN (AuditLog del panel)', async () => {
    const rec = RECOMENDACIONES_GCE018[0]!;
    const prisma = makePrisma({
      rules: REGLAS_GCE018.map((r) => kbRow(r.code)),
      factorMFs: [{ id: 'mf1', factorId: 'f1', name: 'Deficiente', type: 'triangular', parameters: [0, 0, 0.5] }],
      recs: [{ id: 'rec1', name: rec.name, scope: rec.scope, scopeId: null, antecedents: rec.antecedent, templateEs: 'texto del admin', severity: rec.severity, minMu: 0.9, source: rec.source, isActive: true }],
      audit: [{ entityType: 'MembershipFunctionConfig', entityId: 'mf1' }, { entityType: 'RecommendationRule', entityId: 'rec1' }],
    });
    const res = await syncKnowledgeBase(prisma as never, { userId: 'u1' });
    expect(prisma.membershipFunctionConfig.update).not.toHaveBeenCalled();
    expect(prisma.recommendationRule.update).not.toHaveBeenCalled();
    expect(res.respetadas.mfFactor).toBe(1);
    expect(res.respetadas.recomendaciones).toEqual([rec.name]);
    // Las otras 2 MFs del factor hoja se crean en bloque (createMany, sin N+1)
    expect(prisma.membershipFunctionConfig.createMany).toHaveBeenCalledTimes(1);
    expect(res.cambios.mfFactorCreadas).toBe(2);
    expect(MF_TABLA4.Deficiente.type).toBe('trapezoidal');
  });

  it('deja UNA fila de AuditLog KnowledgeBase con el resumen', async () => {
    const prisma = makePrisma({ rules: REGLAS_GCE018.map((r) => kbRow(r.code)) });
    await syncKnowledgeBase(prisma as never, { userId: 'u1' });
    expect(writeAuditLog).toHaveBeenCalledTimes(1);
    expect(writeAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'u1',
      entityType: 'KnowledgeBase',
      newValues: expect.objectContaining({ cambios: expect.any(Object), respetadas: expect.any(Object) }),
    }), { tx: prisma });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
