import { prisma } from '../../config/prisma.js';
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
const ruleSelect = { id: true, componentId: true, antecedents: true, consequent: true, weight: true, isActive: true, createdAt: true, updatedAt: true } as const;
const engineConfigSelect = { id: true, componentId: true, tNorm: true, tConorm: true, defuzzMethod: true, aggregationOperator: true, createdAt: true, updatedAt: true } as const;
const recRuleSelect = { id: true, name: true, scope: true, scopeId: true, antecedents: true, templateEs: true, severity: true, minMu: true, isActive: true, createdAt: true, updatedAt: true } as const;

export const expertAdminRepository = {
  // ─── MFs for factors ────────────────────────────────────────────────────────

  findMFsByFactor(factorId: string) {
    return prisma.membershipFunctionConfig.findMany({ where: { factorId }, select: mfSelect, orderBy: { name: 'asc' } });
  },

  async upsertMF(data: UpsertMFInput) {
    const existing = await prisma.membershipFunctionConfig.findFirst({ where: { factorId: data.factorId, name: data.name }, select: mfSelect });
    if (existing) {
      return prisma.membershipFunctionConfig.update({ where: { id: existing.id }, data: { type: data.type, parameters: data.parameters }, select: mfSelect });
    }
    return prisma.membershipFunctionConfig.create({ data: { factorId: data.factorId, name: data.name, type: data.type, parameters: data.parameters }, select: mfSelect });
  },

  // ─── Output MFs for components ───────────────────────────────────────────────

  findOutputMFsByComponent(componentId: string) {
    return prisma.componentOutputMF.findMany({ where: { componentId }, select: outputMFSelect, orderBy: { name: 'asc' } });
  },

  upsertOutputMF(data: UpsertOutputMFInput) {
    return prisma.componentOutputMF.upsert({
      where: { componentId_name: { componentId: data.componentId, name: data.name } },
      create: { componentId: data.componentId, name: data.name, type: data.type, parameters: data.parameters },
      update: { type: data.type, parameters: data.parameters },
      select: outputMFSelect,
    });
  },

  // ─── Fuzzy Rules ─────────────────────────────────────────────────────────────

  findRulesByComponent(componentId: string) {
    return prisma.fuzzyRule.findMany({ where: { componentId }, select: ruleSelect, orderBy: { createdAt: 'asc' } });
  },

  findRuleById(id: string) {
    return prisma.fuzzyRule.findUnique({ where: { id }, select: ruleSelect });
  },

  createRule(data: CreateRuleInput) {
    return prisma.fuzzyRule.create({
      data: {
        componentId: data.componentId,
        antecedents: data.antecedents as object,
        consequent: data.consequent as object,
        weight: data.weight,
      },
      select: ruleSelect,
    });
  },

  updateRule(id: string, data: UpdateRuleInput) {
    return prisma.fuzzyRule.update({
      where: { id },
      data: {
        ...(data.antecedents !== undefined && { antecedents: data.antecedents as object }),
        ...(data.consequent !== undefined && { consequent: data.consequent as object }),
        ...(data.weight !== undefined && { weight: data.weight }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
      },
      select: ruleSelect,
    });
  },

  deleteRule(id: string) {
    return prisma.fuzzyRule.delete({ where: { id } });
  },

  // ─── Engine Config ────────────────────────────────────────────────────────────

  findEngineConfig(componentId: string) {
    return prisma.fuzzyEngineConfig.findUnique({ where: { componentId }, select: engineConfigSelect });
  },

  upsertEngineConfig(data: UpsertEngineConfigInput) {
    const { componentId, ...rest } = data;
    return prisma.fuzzyEngineConfig.upsert({
      where: { componentId },
      create: { componentId, ...rest },
      update: rest,
      select: engineConfigSelect,
    });
  },

  // ─── Recommendation Rules ─────────────────────────────────────────────────────

  findAllRecommendationRules() {
    return prisma.recommendationRule.findMany({ where: { isActive: true }, select: recRuleSelect, orderBy: { createdAt: 'asc' } });
  },

  findRecommendationRuleById(id: string) {
    return prisma.recommendationRule.findUnique({ where: { id }, select: recRuleSelect });
  },

  createRecommendationRule(data: CreateRecommendationRuleInput) {
    return prisma.recommendationRule.create({
      data: {
        name: data.name,
        scope: data.scope,
        scopeId: data.scopeId,
        antecedents: data.antecedents as object,
        templateEs: data.templateEs,
        severity: data.severity,
        minMu: data.minMu,
      },
      select: recRuleSelect,
    });
  },

  updateRecommendationRule(id: string, data: UpdateRecommendationRuleInput) {
    return prisma.recommendationRule.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.scope !== undefined && { scope: data.scope }),
        ...(data.scopeId !== undefined && { scopeId: data.scopeId }),
        ...(data.antecedents !== undefined && { antecedents: data.antecedents as object }),
        ...(data.templateEs !== undefined && { templateEs: data.templateEs }),
        ...(data.severity !== undefined && { severity: data.severity }),
        ...(data.minMu !== undefined && { minMu: data.minMu }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
      },
      select: recRuleSelect,
    });
  },

  deleteRecommendationRule(id: string) {
    return prisma.recommendationRule.delete({ where: { id } });
  },
};
