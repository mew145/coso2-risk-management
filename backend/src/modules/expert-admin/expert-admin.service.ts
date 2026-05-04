import { AppError } from '../../shared/errors/appError.js';
import { prisma } from '../../config/prisma.js';
import { expertAdminRepository as repo } from './expert-admin.repository.js';
import type {
  UpsertMFInput,
  UpsertOutputMFInput,
  CreateRuleInput,
  UpdateRuleInput,
  UpsertEngineConfigInput,
  CreateRecommendationRuleInput,
  UpdateRecommendationRuleInput,
} from './expert-admin.dto.js';

export const expertAdminService = {
  // ─── Factor MFs ──────────────────────────────────────────────────────────────

  async getMFsByFactor(factorId: string) {
    return repo.findMFsByFactor(factorId);
  },

  async upsertMF(data: UpsertMFInput, userId: string) {
    const prev = await repo.findMFsByFactor(data.factorId).then((mfs) => mfs.find((m) => m.name === data.name));
    const result = await repo.upsertMF(data);
    await prisma.auditLog.create({
      data: { userId, action: prev ? 'UPDATE' : 'CREATE', entityType: 'MembershipFunctionConfig', entityId: result.id, ...(prev && { previousValues: prev }), newValues: result },
    });
    return result;
  },

  // ─── Output MFs ───────────────────────────────────────────────────────────────

  async getOutputMFsByComponent(componentId: string) {
    return repo.findOutputMFsByComponent(componentId);
  },

  async upsertOutputMF(data: UpsertOutputMFInput, userId: string) {
    const prev = await repo.findOutputMFsByComponent(data.componentId).then((mfs) => mfs.find((m) => m.name === data.name));
    const result = await repo.upsertOutputMF(data);
    await prisma.auditLog.create({
      data: { userId, action: prev ? 'UPDATE' : 'CREATE', entityType: 'ComponentOutputMF', entityId: result.id, ...(prev && { previousValues: prev }), newValues: result },
    });
    return result;
  },

  // ─── Fuzzy Rules ─────────────────────────────────────────────────────────────

  async getRulesByComponent(componentId: string) {
    return repo.findRulesByComponent(componentId);
  },

  async createRule(data: CreateRuleInput, userId: string) {
    const result = await repo.createRule(data);
    await prisma.auditLog.create({
      data: { userId, action: 'CREATE', entityType: 'FuzzyRule', entityId: result.id, newValues: result },
    });
    return result;
  },

  async updateRule(id: string, data: UpdateRuleInput, userId: string) {
    const prev = await repo.findRuleById(id);
    if (!prev) throw AppError.notFound('Regla no encontrada');
    const result = await repo.updateRule(id, data);
    await prisma.auditLog.create({
      data: { userId, action: 'UPDATE', entityType: 'FuzzyRule', entityId: id, previousValues: prev, newValues: result },
    });
    return result;
  },

  async deleteRule(id: string, userId: string) {
    const prev = await repo.findRuleById(id);
    if (!prev) throw AppError.notFound('Regla no encontrada');
    await repo.deleteRule(id);
    await prisma.auditLog.create({
      data: { userId, action: 'DELETE', entityType: 'FuzzyRule', entityId: id, previousValues: prev },
    });
  },

  // ─── Engine Config ────────────────────────────────────────────────────────────

  async getEngineConfig(componentId: string) {
    return repo.findEngineConfig(componentId);
  },

  async upsertEngineConfig(data: UpsertEngineConfigInput, userId: string) {
    const prev = await repo.findEngineConfig(data.componentId);
    const result = await repo.upsertEngineConfig(data);
    await prisma.auditLog.create({
      data: { userId, action: prev ? 'UPDATE' : 'CREATE', entityType: 'FuzzyEngineConfig', entityId: result.id, ...(prev && { previousValues: prev }), newValues: result },
    });
    return result;
  },

  // ─── Recommendation Rules ─────────────────────────────────────────────────────

  async getAllRecommendationRules() {
    return repo.findAllRecommendationRules();
  },

  async createRecommendationRule(data: CreateRecommendationRuleInput, userId: string) {
    const result = await repo.createRecommendationRule(data);
    await prisma.auditLog.create({
      data: { userId, action: 'CREATE', entityType: 'RecommendationRule', entityId: result.id, newValues: result },
    });
    return result;
  },

  async updateRecommendationRule(id: string, data: UpdateRecommendationRuleInput, userId: string) {
    const prev = await repo.findRecommendationRuleById(id);
    if (!prev) throw AppError.notFound('Regla de recomendación no encontrada');
    const result = await repo.updateRecommendationRule(id, data);
    await prisma.auditLog.create({
      data: { userId, action: 'UPDATE', entityType: 'RecommendationRule', entityId: id, previousValues: prev, newValues: result },
    });
    return result;
  },

  async deleteRecommendationRule(id: string, userId: string) {
    const prev = await repo.findRecommendationRuleById(id);
    if (!prev) throw AppError.notFound('Regla de recomendación no encontrada');
    await repo.deleteRecommendationRule(id);
    await prisma.auditLog.create({
      data: { userId, action: 'DELETE', entityType: 'RecommendationRule', entityId: id, previousValues: prev },
    });
  },
};
