import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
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

/**
 * Todas las mutaciones escriben la configuración del motor y su AuditLog en la
 * MISMA transacción: si la auditoría falla, el cambio no se persiste (COSO).
 */
export const expertAdminService = {
  // ─── Factor MFs ──────────────────────────────────────────────────────────────

  async getMFsByFactor(factorId: string) {
    return repo.findMFsByFactor(factorId);
  },

  async upsertMF(data: UpsertMFInput, userId: string) {
    const prev = await repo.findMFsByFactor(data.factorId).then((mfs) => mfs.find((m) => m.name === data.name));
    return prisma.$transaction(async (tx) => {
      const result = await repo.upsertMF(data, tx);
      // El AuditLog de UPDATE/CREATE por un ADMIN marca la MF como ajustada: la sincronización G/CE-018 la respeta
      await writeAuditLog({ userId, action: prev ? 'UPDATE' : 'CREATE', entityType: 'MembershipFunctionConfig', entityId: result.id, ...(prev && { previousValues: prev }), newValues: result }, { tx });
      return result;
    });
  },

  // ─── Output MFs ───────────────────────────────────────────────────────────────

  async getOutputMFsByComponent(componentId: string) {
    return repo.findOutputMFsByComponent(componentId);
  },

  async upsertOutputMF(data: UpsertOutputMFInput, userId: string) {
    const prev = await repo.findOutputMFsByComponent(data.componentId).then((mfs) => mfs.find((m) => m.name === data.name));
    return prisma.$transaction(async (tx) => {
      const result = await repo.upsertOutputMF(data, tx);
      await writeAuditLog({ userId, action: prev ? 'UPDATE' : 'CREATE', entityType: 'ComponentOutputMF', entityId: result.id, ...(prev && { previousValues: prev }), newValues: result }, { tx });
      return result;
    });
  },

  // ─── Fuzzy Rules ─────────────────────────────────────────────────────────────

  async getRulesByComponent(componentId: string) {
    return repo.findRulesByComponent(componentId);
  },

  async getGenericRules() {
    return repo.findGenericRules();
  },

  async createRule(data: CreateRuleInput, userId: string) {
    return prisma.$transaction(async (tx) => {
      const result = await repo.createRule(data, tx);
      await writeAuditLog({ userId, action: 'CREATE', entityType: 'FuzzyRule', entityId: result.id, newValues: result }, { tx });
      return result;
    });
  },

  async updateRule(id: string, data: UpdateRuleInput, userId: string) {
    const prev = await repo.findRuleById(id);
    if (!prev) throw AppError.notFound('Regla no encontrada');
    return prisma.$transaction(async (tx) => {
      // Regla de la base de conocimiento (con código): el ajuste del ADMIN prevalece sobre la sincronización G/CE-018
      const result = await repo.updateRule(id, { ...data, ...(prev.code && { adminOverride: true }) }, tx);
      await writeAuditLog({ userId, action: 'UPDATE', entityType: 'FuzzyRule', entityId: id, previousValues: prev, newValues: result }, { tx });
      return result;
    });
  },

  async deleteRule(id: string, userId: string) {
    const prev = await repo.findRuleById(id);
    if (!prev) throw AppError.notFound('Regla no encontrada');
    if (prev.code) {
      throw AppError.badRequest(
        `La regla ${prev.code} pertenece a la base de conocimiento G/CE-018 y los diagnósticos emitidos la citan: no puede eliminarse. Desactívela en su lugar.`,
      );
    }
    await prisma.$transaction(async (tx) => {
      await repo.deleteRule(id, tx);
      await writeAuditLog({ userId, action: 'DELETE', entityType: 'FuzzyRule', entityId: id, previousValues: prev }, { tx });
    });
  },

  // ─── Engine Config ────────────────────────────────────────────────────────────

  async getEngineConfig(componentId: string) {
    return repo.findEngineConfig(componentId);
  },

  async upsertEngineConfig(data: UpsertEngineConfigInput, userId: string) {
    const prev = await repo.findEngineConfig(data.componentId);
    return prisma.$transaction(async (tx) => {
      const result = await repo.upsertEngineConfig(data, tx);
      await writeAuditLog({ userId, action: prev ? 'UPDATE' : 'CREATE', entityType: 'FuzzyEngineConfig', entityId: result.id, ...(prev && { previousValues: prev }), newValues: result }, { tx });
      return result;
    });
  },

  // ─── Recommendation Rules ─────────────────────────────────────────────────────

  async getAllRecommendationRules() {
    return repo.findAllRecommendationRules();
  },

  async createRecommendationRule(data: CreateRecommendationRuleInput, userId: string) {
    return prisma.$transaction(async (tx) => {
      const result = await repo.createRecommendationRule(data, tx);
      await writeAuditLog({ userId, action: 'CREATE', entityType: 'RecommendationRule', entityId: result.id, newValues: result }, { tx });
      return result;
    });
  },

  async updateRecommendationRule(id: string, data: UpdateRecommendationRuleInput, userId: string) {
    const prev = await repo.findRecommendationRuleById(id);
    if (!prev) throw AppError.notFound('Regla de recomendación no encontrada');
    return prisma.$transaction(async (tx) => {
      const result = await repo.updateRecommendationRule(id, data, tx);
      await writeAuditLog({ userId, action: 'UPDATE', entityType: 'RecommendationRule', entityId: id, previousValues: prev, newValues: result }, { tx });
      return result;
    });
  },

  /**
   * Reglas con fuente (base de conocimiento G/CE-018 o citadas por diagnósticos) → baja lógica (isActive=false).
   * Reglas manuales sin fuente → borrado físico.
   */
  async deleteRecommendationRule(id: string, userId: string): Promise<{ soft: boolean }> {
    const prev = await repo.findRecommendationRuleById(id);
    if (!prev) throw AppError.notFound('Regla de recomendación no encontrada');
    if (prev.source) {
      await prisma.$transaction(async (tx) => {
        const result = await repo.updateRecommendationRule(id, { isActive: false }, tx);
        await writeAuditLog({ userId, action: 'DELETE', entityType: 'RecommendationRule', entityId: id, previousValues: prev, newValues: result, reason: 'Baja lógica: regla con fuente (base de conocimiento)' }, { tx });
      });
      return { soft: true };
    }
    await prisma.$transaction(async (tx) => {
      await repo.deleteRecommendationRule(id, tx);
      await writeAuditLog({ userId, action: 'DELETE', entityType: 'RecommendationRule', entityId: id, previousValues: prev }, { tx });
    });
    return { soft: false };
  },
};
