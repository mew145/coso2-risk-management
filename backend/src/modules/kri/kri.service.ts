import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { assertProjectAccess, accessibleProjectIds } from '../../shared/utils/access.js';
import { kriRepository, computeKRIStatus } from './kri.repository.js';
import { getIO } from '../../websocket/socket.js';
import { WS_EVENTS } from '../../websocket/events.js';
import { notificationService } from '../notifications/notification.service.js';
import { invalidateDashboardCache } from '../dashboard/dashboard.service.js';
import type {
  CreateKRIInput,
  UpdateKRIInput,
  RecordMeasurementInput,
  HistoryQueryInput,
} from './kri.dto.js';
import { KRIStatus } from '../../generated/prisma/client.js';

export class KRIService {
  async createKRI(dto: CreateKRIInput, userId: string, ipAddress?: string) {
    const project = await prisma.auditProject.findFirst({
      where: { id: dto.projectId, deletedAt: null },
      select: { id: true },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const component = await prisma.cosoComponent.findUnique({
      where: { id: dto.componentId },
      select: { id: true },
    });
    if (!component) throw AppError.notFound('Componente no encontrado');

    if (dto.riskId) await this._assertRiskInProject(dto.riskId, dto.projectId);

    const created = await prisma.$transaction(async (tx) => {
      const kri = await kriRepository.create({
        projectId: dto.projectId,
        componentId: dto.componentId,
        name: dto.name,
        description: dto.description,
        formula: dto.formula,
        unit: dto.unit,
        riskId: dto.riskId,
        frequency: dto.frequency,
        greenMax: dto.greenMax,
        yellowMax: dto.yellowMax,
      }, tx);

      await writeAuditLog({
        userId,
        action: 'CREATE',
        entityType: 'KRI',
        entityId: kri.id,
        newValues: JSON.parse(
          JSON.stringify({
            name: dto.name,
            formula: dto.formula,
            greenMax: dto.greenMax,
            yellowMax: dto.yellowMax,
            frequency: dto.frequency,
          }),
        ),
        ipAddress: ipAddress ?? null,
      }, { tx });

      return kri;
    });
    await invalidateDashboardCache(dto.projectId);
    return created;
  }

  async updateKRI(id: string, dto: UpdateKRIInput, userId: string, ipAddress?: string) {
    const existing = await kriRepository.findById(id);
    if (!existing) throw AppError.notFound('KRI no encontrado');

    if (dto.componentId && dto.componentId !== existing.componentId) {
      const component = await prisma.cosoComponent.findUnique({
        where: { id: dto.componentId },
        select: { id: true },
      });
      if (!component) throw AppError.notFound('Componente no encontrado');
    }

    if (dto.riskId) await this._assertRiskInProject(dto.riskId, existing.projectId);

    // Cambios de umbrales NO recalculan el historial — las mediciones
    // guardan su status tal como se clasificaron en su momento (inmutables).

    const updateData: Parameters<typeof kriRepository.update>[1] = {};
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.formula !== undefined) updateData.formula = dto.formula;
    if (dto.unit !== undefined) updateData.unit = dto.unit;
    if (dto.componentId !== undefined) updateData.componentId = dto.componentId;
    if (dto.riskId !== undefined) updateData.riskId = dto.riskId;
    if (dto.frequency !== undefined) updateData.frequency = dto.frequency;
    if (dto.greenMax !== undefined) updateData.greenMax = dto.greenMax;
    if (dto.yellowMax !== undefined) updateData.yellowMax = dto.yellowMax;
    if (dto.isActive !== undefined) updateData.isActive = dto.isActive;

    const updated = await prisma.$transaction(async (tx) => {
      const kri = await kriRepository.update(id, updateData, tx);

      if (Object.keys(updateData).length > 0) {
        await writeAuditLog({
          userId,
          action: 'UPDATE',
          entityType: 'KRI',
          entityId: id,
          previousValues: JSON.parse(
            JSON.stringify({
              name: existing.name,
              formula: existing.formula,
              greenMax: existing.greenMax,
              yellowMax: existing.yellowMax,
              isActive: existing.isActive,
            }),
          ),
          newValues: JSON.parse(JSON.stringify(updateData)),
          ipAddress: ipAddress ?? null,
        }, { tx });
      }

      return kri;
    });
    await invalidateDashboardCache(existing.projectId);
    return updated;
  }

  /** Ciclo COSO: el riesgo monitoreado debe existir y ser del MISMO proyecto que el KRI. */
  private async _assertRiskInProject(riskId: string, projectId: string) {
    const risk = await prisma.risk.findFirst({
      where: { id: riskId, deletedAt: null },
      select: { id: true, projectId: true },
    });
    if (!risk) throw AppError.notFound('Riesgo vinculado no encontrado');
    if (risk.projectId !== projectId) {
      throw AppError.badRequest('El riesgo vinculado no pertenece al proyecto del KRI');
    }
  }

  async deleteKRI(id: string, userId: string, ipAddress?: string) {
    const existing = await kriRepository.findById(id);
    if (!existing) throw AppError.notFound('KRI no encontrado');

    await prisma.$transaction(async (tx) => {
      await kriRepository.softDelete(id, tx);

      await writeAuditLog({
        userId,
        action: 'DELETE',
        entityType: 'KRI',
        entityId: id,
        previousValues: JSON.parse(
          JSON.stringify({ name: existing.name, formula: existing.formula }),
        ),
        newValues: { deletedAt: new Date().toISOString() },
        ipAddress: ipAddress ?? null,
      }, { tx });
    });
    await invalidateDashboardCache(existing.projectId);
  }

  async findKRIs(params: {
    search?: string;
    projectId?: string;
    componentId?: string;
    status?: KRIStatus;
    isActive?: boolean;
    cursor?: string;
    limit?: number;
  }, userId: string, role: string) {
    const projectIds = await accessibleProjectIds(userId, role);
    params = { ...params, projectIds } as typeof params;
    if (!params.status) {
      return kriRepository.findAll(params);
    }
    // El status deriva de la última medición (no es columna filtrable en DB).
    // Para que totalCount y paginación sean correctos al filtrar por status,
    // se traen todos los KRIs (volumen bajo) y se filtra/pagina en memoria.
    const all = await kriRepository.findAll({ ...params, cursor: undefined, limit: 1000 });
    const filtered = all.items.filter(
      (k) => k.latestMeasurement?.status === params.status,
    );
    return {
      items: filtered,
      totalCount: filtered.length,
      nextCursor: null,
    };
  }

  /** Conteo de KRIs por status (semáforo) para las tarjetas KPI. */
  async getStats(projectId: string | undefined, userId: string, role: string) {
    const projectIds = await accessibleProjectIds(userId, role);
    return kriRepository.getStatusCounts(projectId, projectIds);
  }

  async findById(id: string, userId?: string, role?: string) {
    const kri = await kriRepository.findByIdDetailed(id);
    if (!kri) throw AppError.notFound('KRI no encontrado');
    if (userId && role) {
      await assertProjectAccess(kri.projectId, userId, role);
    }
    return kri;
  }

  async recordMeasurement(
    kriId: string,
    dto: RecordMeasurementInput,
    userId: string,
    ipAddress?: string,
    role?: string,
  ) {
    const kri = await kriRepository.findById(kriId);
    if (!kri) throw AppError.notFound('KRI no encontrado');
    if (role) await assertProjectAccess(kri.projectId, userId, role);
    if (!kri.isActive) throw AppError.badRequest('No se pueden registrar mediciones en un KRI inactivo');

    const status = computeKRIStatus(dto.value, kri.greenMax, kri.yellowMax);

    const measurement = await prisma.$transaction(async (tx) => {
      const m = await kriRepository.createMeasurement({
        kriId,
        value: dto.value,
        status,
        calculatedAt: dto.calculatedAt,
      }, tx);

      await writeAuditLog({
        userId,
        action: 'CREATE',
        entityType: 'KRIHistory',
        entityId: m.id,
        newValues: JSON.parse(
          JSON.stringify({ kriId, value: dto.value, status }),
        ),
        ipAddress: ipAddress ?? null,
      }, { tx });
      return m;
    });
    await invalidateDashboardCache(kri.projectId);

    if (status === KRIStatus.RED) {
      void this._notifyKRIAlert(kriId, kri.projectId, kri.name, dto.value);
    }

    return measurement;
  }

  private async _notifyKRIAlert(kriId: string, projectId: string, kriName: string, value: number) {
    try {
      const project = await prisma.auditProject.findUnique({
        where: { id: projectId },
        select: { managerId: true, supervisorId: true },
      });
      if (!project) return;

      const title = 'Alerta KRI: Indicador en estado ROJO';
      const message = `El KRI "${kriName}" registró valor ${value} (estado: ROJO)`;
      const metadata = { kriId, value };
      const io = getIO();
      const wsPayload = { kriId, kriName, value, status: 'RED' };

      const usersToNotify = [...new Set([project.managerId, project.supervisorId])];
      for (const uid of usersToNotify) {
        const notif = await notificationService.createForUser(uid, 'KRI_ALERT', title, message, metadata);
        io.to(`user:${uid}`).emit(WS_EVENTS.NOTIFICATION_NEW, notif);
        io.to(`user:${uid}`).emit(WS_EVENTS.KRI_ALERT, wsPayload);
      }
    } catch {
      // Non-critical path
    }
  }

  async getHistory(kriId: string, query: HistoryQueryInput, userId: string, role: string) {
    const kri = await kriRepository.findById(kriId);
    if (!kri) throw AppError.notFound('KRI no encontrado');
    await assertProjectAccess(kri.projectId, userId, role);
    return kriRepository.findHistory(kriId, query);
  }
}

export const kriService = new KRIService();
