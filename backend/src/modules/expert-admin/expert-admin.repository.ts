import { prisma } from '../../config/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type {
  UpsertMFInput,
  UpsertOutputMFInput,
  CreateRuleInput,
  UpdateRuleInput,
  UpsertEngineConfigInput,
  CreateRecommendationRuleInput,
  UpdateRecommendationRuleInput,
} from './expert-admin.dto.js';

const mfSelect = { id: true, factorId: true, name: true, type: true, parameters: true, createdAt: true, updatedAt: true } as const;
const outputMFSelect = { id: true, componentId: true, name: true, type: true, parameters: true, createdAt: true, updatedAt: true } as const;
const ruleSelect = { id: true, componentId: true, code: true, source: true, scope: true, antecedents: true, consequent: true, weight: true, isActive: true, adminOverride: true, createdAt: true, updatedAt: true } as const;
const engineConfigSelect = { id: true, componentId: true, tNorm: true, tConorm: true, defuzzMethod: true, cgrBinaryThreshold: true, createdAt: true, updatedAt: true } as const;
const recRuleSelect = { id: true, name: true, scope: true, scopeId: true, antecedents: true, templateEs: true, severity: true, minMu: true, source: true, isActive: true, createdAt: true, updatedAt: true } as const;

/** Cliente Prisma o de transacción: permite escribir mutación + AuditLog atómicamente. */
type Db = Prisma.TransactionClient;

export const expertAdminRepository = {
  // ─── MFs for factors ────────────────────────────────────────────────────────

  findMFsByFactor(factorId: string) {
    return prisma.membershipFunctionConfig.findMany({ where: { factorId }, select: mfSelect, orderBy: { name: 'asc' } });
  },

  async upsertMF(data: UpsertMFInput, db: Db = prisma) {
    const existing = await db.membershipFunctionConfig.findFirst({ where: { factorId: data.factorId, name: data.name }, select: mfSelect });
    if (existing) {
      return db.membershipFunctionConfig.update({ where: { id: existing.id }, data: { type: data.type, parameters: data.parameters }, select: mfSelect });
    }
    return db.membershipFunctionConfig.create({ data: { factorId: data.factorId, name: data.name, type: data.type, parameters: data.parameters }, select: mfSelect });
  },

  // ─── Output MFs for components ───────────────────────────────────────────────

  findOutputMFsByComponent(componentId: string) {
    return prisma.componentOutputMF.findMany({ where: { componentId }, select: outputMFSelect, orderBy: { name: 'asc' } });
  },

  upsertOutputMF(data: UpsertOutputMFInput, db: Db = prisma) {
    return db.componentOutputMF.upsert({
      where: { componentId_name: { componentId: data.componentId, name: data.name } },
      create: { componentId: data.componentId, name: data.name, type: data.type, parameters: data.parameters },
      update: { type: data.type, parameters: data.parameters },
      select: outputMFSelect,
    });
  },

  // ─── Fuzzy Rules ─────────────────────────────────────────────────────────────

  /** Reglas PROPIAS de un componente (scope COMPONENTE). Las genéricas/PCI se listan aparte. */
  findRulesByComponent(componentId: string) {
    return prisma.fuzzyRule.findMany({
      where: { componentId, scope: { not: 'PCI' } },
      select: ruleSelect,
      orderBy: [{ code: 'asc' }, { createdAt: 'asc' }],
    });
  },

  /** Base de conocimiento global: reglas genéricas (componentId null) y todas las de alcance PCI. */
  findGenericRules() {
    return prisma.fuzzyRule.findMany({
      where: { OR: [{ componentId: null }, { scope: 'PCI' }] },
      select: ruleSelect,
      orderBy: [{ scope: 'asc' }, { code: 'asc' }, { createdAt: 'asc' }],
    });
  },

  findRuleById(id: string) {
    return prisma.fuzzyRule.findUnique({ where: { id }, select: ruleSelect });
  },

  createRule(data: CreateRuleInput, db: Db = prisma) {
    return db.fuzzyRule.create({
      data: {
        componentId: data.componentId,
        scope: data.scope,
        source: data.source ?? null,
        antecedents: data.antecedents as object,
        consequent: data.consequent as object,
        weight: data.weight,
      },
      select: ruleSelect,
    });
  },

  updateRule(id: string, data: UpdateRuleInput & { adminOverride?: boolean }, db: Db = prisma) {
    return db.fuzzyRule.update({
      where: { id },
      data: {
        ...(data.antecedents !== undefined && { antecedents: data.antecedents as object }),
        ...(data.consequent !== undefined && { consequent: data.consequent as object }),
        ...(data.weight !== undefined && { weight: data.weight }),
        ...(data.source !== undefined && { source: data.source }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.adminOverride !== undefined && { adminOverride: data.adminOverride }),
      },
      select: ruleSelect,
    });
  },

  deleteRule(id: string, db: Db = prisma) {
    return db.fuzzyRule.delete({ where: { id } });
  },

  // ─── Engine Config ────────────────────────────────────────────────────────────

  findEngineConfig(componentId: string) {
    return prisma.fuzzyEngineConfig.findUnique({ where: { componentId }, select: engineConfigSelect });
  },

  upsertEngineConfig(data: UpsertEngineConfigInput, db: Db = prisma) {
    // aggregationOperator es legacy (no usado por el motor v3): se ignora
    const { componentId, aggregationOperator: _ignored, ...rest } = data;
    return db.fuzzyEngineConfig.upsert({
      where: { componentId },
      create: { componentId, ...rest },
      update: rest,
      select: engineConfigSelect,
    });
  },

  // ─── Recommendation Rules ─────────────────────────────────────────────────────

  /** Incluye las inactivas para que el ADMIN pueda reactivarlas. */
  findAllRecommendationRules() {
    return prisma.recommendationRule.findMany({ select: recRuleSelect, orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }] });
  },

  findRecommendationRuleById(id: string) {
    return prisma.recommendationRule.findUnique({ where: { id }, select: recRuleSelect });
  },

  createRecommendationRule(data: CreateRecommendationRuleInput, db: Db = prisma) {
    return db.recommendationRule.create({
      data: {
        name: data.name,
        scope: data.scope,
        scopeId: data.scopeId ?? null,
        antecedents: data.antecedents as object,
        templateEs: data.templateEs,
        severity: data.severity,
        minMu: data.minMu,
        source: data.source ?? null,
      },
      select: recRuleSelect,
    });
  },

  updateRecommendationRule(id: string, data: UpdateRecommendationRuleInput, db: Db = prisma) {
    return db.recommendationRule.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.scope !== undefined && { scope: data.scope }),
        ...(data.scopeId !== undefined && { scopeId: data.scopeId }),
        ...(data.antecedents !== undefined && { antecedents: data.antecedents as object }),
        ...(data.templateEs !== undefined && { templateEs: data.templateEs }),
        ...(data.severity !== undefined && { severity: data.severity }),
        ...(data.minMu !== undefined && { minMu: data.minMu }),
        ...(data.source !== undefined && { source: data.source }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
      },
      select: recRuleSelect,
    });
  },

  deleteRecommendationRule(id: string, db: Db = prisma) {
    return db.recommendationRule.delete({ where: { id } });
  },
};
