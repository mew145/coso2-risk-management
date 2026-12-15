import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../../config/prisma.js', () => {
  const prisma: Record<string, unknown> = {
    fuzzyRule: { findUnique: vi.fn(), delete: vi.fn(), update: vi.fn() },
    recommendationRule: { findUnique: vi.fn(), delete: vi.fn(), update: vi.fn() },
  };
  // Transacción interactiva simulada: el callback recibe el mismo cliente (tx)
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma));
  return { prisma };
});
vi.mock('../../../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));

import { prisma } from '../../../config/prisma.js';
import { writeAuditLog } from '../../../shared/utils/audit.js';
import {
  CreateRuleDto,
  UpdateRecommendationRuleDto,
  UpsertMFDto,
  UpsertOutputMFDto,
} from '../expert-admin.dto.js';
import { expertAdminService } from '../expert-admin.service.js';

const UUID = '3f1c2a4e-8b7d-4c1a-9e2f-1a2b3c4d5e6f';
const term = (factorId: string) => ({ type: 'TERM', factorId, linguisticValue: 'Deficiente' });

describe('DTO de reglas — gramática del antecedente', () => {
  it('rechaza un AND vacío (dispararía con μ = 1)', () => {
    const r = CreateRuleDto.safeParse({ componentId: UUID, antecedents: { type: 'AND', children: [] }, consequent: { linguisticValue: 'Deficiente' } });
    expect(r.success).toBe(false);
  });

  it('rechaza un OR vacío anidado', () => {
    const r = CreateRuleDto.safeParse({ antecedents: { type: 'AND', children: [term('SELF'), { type: 'OR', children: [] }] }, consequent: { linguisticValue: 'Aceptable' } });
    expect(r.success).toBe(false);
  });

  it('rechaza un TERM sin factor', () => {
    const r = CreateRuleDto.safeParse({ antecedents: term(''), consequent: { linguisticValue: 'Aceptable' } });
    expect(r.success).toBe(false);
  });

  it('acepta variables simbólicas y crea reglas genéricas (componentId null) por defecto', () => {
    const r = CreateRuleDto.safeParse({ antecedents: { type: 'AND', children: [term('SELF'), term('AMBIENTE_CONTROL')] }, consequent: { linguisticValue: 'Deficiente' } });
    expect(r.success).toBe(true);
    expect(r.success && r.data.componentId).toBeNull();
    expect(r.success && r.data.scope).toBe('COMPONENTE');
  });

  it('rechaza una regla PCI asociada a un componente', () => {
    const r = CreateRuleDto.safeParse({ componentId: UUID, scope: 'PCI', antecedents: term('PCI'), consequent: { linguisticValue: 'Deficiente' } });
    expect(r.success).toBe(false);
  });
});

describe('DTO de reglas de recomendación — actualización parcial', () => {
  it('un PUT parcial NO inyecta minMu = 0.5 (zod 4 .partial() conserva defaults)', () => {
    const r = UpdateRecommendationRuleDto.safeParse({ isActive: false });
    expect(r.success).toBe(true);
    expect(r.success && r.data).toEqual({ isActive: false });
    expect(r.success && 'minMu' in r.data).toBe(false);
  });

  it('respeta minMu cuando se envía', () => {
    const r = UpdateRecommendationRuleDto.safeParse({ minMu: 0.8 });
    expect(r.success && r.data.minMu).toBe(0.8);
  });
});

describe('DTO de funciones de pertenencia — parámetros por tipo', () => {
  const mf = (type: string, parameters: number[]) => UpsertMFDto.safeParse({ factorId: UUID, name: 'Aceptable', type, parameters });
  it('triangular: 3 parámetros ordenados', () => {
    expect(mf('triangular', [0.2, 0.5, 0.8]).success).toBe(true);
    expect(mf('triangular', [0.5, 0.2, 0.8]).success).toBe(false);
    expect(mf('triangular', [0.2, 0.5, 0.8, 0.9]).success).toBe(false);
  });
  it('trapezoidal: 4 parámetros ordenados en [0,1]', () => {
    expect(mf('trapezoidal', [0, 0, 0.24, 0.44]).success).toBe(true);
    expect(mf('trapezoidal', [0, 0.3, 0.2, 0.44]).success).toBe(false);
    expect(mf('trapezoidal', [0, 0, 0.24, 1.2]).success).toBe(false);
  });
  it('gaussiana: sigma > 0; singleton: 1 parámetro; campana: 3', () => {
    expect(mf('gaussian', [0.5, 0]).success).toBe(false);
    expect(mf('gaussian', [0.5, 0.1]).success).toBe(true);
    expect(mf('singleton', [0.5]).success).toBe(true);
    expect(mf('bell', [0.1, 0.5, 0.5]).success).toBe(true);
    expect(UpsertOutputMFDto.safeParse({ componentId: UUID, name: 'Aceptable', type: 'bell', parameters: [0, 0.5, 0.5] }).success).toBe(false);
  });
});

describe('expertAdminService — reglas de la base de conocimiento', () => {
  beforeEach(() => vi.clearAllMocks());

  it('no permite borrar una regla con código (400 sugiriendo desactivarla)', async () => {
    vi.mocked(prisma.fuzzyRule.findUnique).mockResolvedValue({ id: 'r1', code: 'GCE-T4-01' } as never);
    await expect(expertAdminService.deleteRule('r1', 'u1')).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('Desactívela') });
    expect(prisma.fuzzyRule.delete).not.toHaveBeenCalled();
  });

  it('borra físicamente una regla manual sin código', async () => {
    vi.mocked(prisma.fuzzyRule.findUnique).mockResolvedValue({ id: 'r2', code: null } as never);
    vi.mocked(prisma.fuzzyRule.delete).mockResolvedValue({} as never);
    await expertAdminService.deleteRule('r2', 'u1');
    expect(prisma.fuzzyRule.delete).toHaveBeenCalled();
    expect(writeAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: 'DELETE', entityType: 'FuzzyRule' }), { tx: expect.anything() });
  });

  it('editar/desactivar una regla con código marca adminOverride = true', async () => {
    vi.mocked(prisma.fuzzyRule.findUnique).mockResolvedValue({ id: 'r1', code: 'GCE-T4-01', isActive: true } as never);
    vi.mocked(prisma.fuzzyRule.update).mockResolvedValue({ id: 'r1', isActive: false, adminOverride: true } as never);
    await expertAdminService.updateRule('r1', { isActive: false }, 'u1');
    expect(vi.mocked(prisma.fuzzyRule.update).mock.calls[0]![0].data).toMatchObject({ isActive: false, adminOverride: true });
  });

  it('recomendación con fuente → baja lógica en lugar de borrado', async () => {
    vi.mocked(prisma.recommendationRule.findUnique).mockResolvedValue({ id: 'x', source: 'G/CE-018 v2' } as never);
    vi.mocked(prisma.recommendationRule.update).mockResolvedValue({ id: 'x', isActive: false } as never);
    const out = await expertAdminService.deleteRecommendationRule('x', 'u1');
    expect(out.soft).toBe(true);
    expect(prisma.recommendationRule.delete).not.toHaveBeenCalled();
    expect(vi.mocked(prisma.recommendationRule.update).mock.calls[0]![0].data).toEqual({ isActive: false });
  });
});

describe('expertAdminService — atomicidad mutación + AuditLog', () => {
  beforeEach(() => vi.clearAllMocks());

  it('el AuditLog se escribe dentro de la transacción (opción tx)', async () => {
    vi.mocked(prisma.fuzzyRule.findUnique).mockResolvedValue({ id: 'r1', code: null } as never);
    vi.mocked(prisma.fuzzyRule.update).mockResolvedValue({ id: 'r1' } as never);
    await expertAdminService.updateRule('r1', { weight: 0.5 }, 'u1');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'UPDATE', entityType: 'FuzzyRule' }),
      expect.objectContaining({ tx: prisma }),
    );
  });

  it('si el AuditLog falla, la transacción se rechaza y el servicio propaga el error', async () => {
    vi.mocked(prisma.fuzzyRule.findUnique).mockResolvedValue({ id: 'r2', code: null } as never);
    vi.mocked(prisma.fuzzyRule.delete).mockResolvedValue({} as never);
    vi.mocked(writeAuditLog).mockRejectedValueOnce(new Error('audit down'));
    await expect(expertAdminService.deleteRule('r2', 'u1')).rejects.toThrow('audit down');
    // el borrado ocurrió dentro del callback de $transaction (→ rollback en Postgres)
    const txCall = vi.mocked(prisma.$transaction).mock.results[0]!;
    await expect(txCall.value).rejects.toThrow('audit down');
  });
});
