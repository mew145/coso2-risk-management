import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { assertProjectAccess } from '../../shared/utils/access.js';
import { kriRepository, computeKRIStatus } from './kri.repository.js';
import { getIO } from '../../websocket/socket.js';
import { WS_EVENTS } from '../../websocket/events.js';
import { notificationService } from '../notifications/notification.service.js';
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

    const kri = await kriRepository.create({
      projectId: dto.projectId,
      componentId: dto.componentId,
      name: dto.name,
      description: dto.description,
      formula: dto.formula,
      unit: dto.unit,
      frequency: dto.frequency,
      greenMax: dto.greenMax,
      yellowMax: dto.yellowMax,
    });

    await prisma.auditLog.create({
      data: {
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
      },
    });

    return kri;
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

    // Cambios de umbrales NO recalculan el historial — las mediciones
    // guardan su status tal como se clasificaron en su momento (inmutables).

    const updateData: Parameters<typeof kriRepository.update>[1] = {};
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.formula !== undefined) updateData.formula = dto.formula;
    if (dto.unit !== undefined) updateData.unit = dto.unit;
    if (dto.componentId !== undefined) updateData.componentId = dto.componentId;
    if (dto.frequency !== undefined) updateData.frequency = dto.frequency;
    if (dto.greenMax !== undefined) updateData.greenMax = dto.greenMax;
    if (dto.yellowMax !== undefined) updateData.yellowMax = dto.yellowMax;
    if (dto.isActive !== undefined) updateData.isActive = dto.isActive;

    const kri = await kriRepository.update(id, updateData);

    if (Object.keys(updateData).length > 0) {
      await prisma.auditLog.create({
        data: {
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
        },
      });
    }

    return kri;
  }

  async deleteKRI(id: string, userId: string, ipAddress?: string) {
    const existing = await kriRepository.findById(id);
    if (!existing) throw AppError.notFound('KRI no encontrado');

    await kriRepository.softDelete(id);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'DELETE',
        entityType: 'KRI',
        entityId: id,
        previousValues: JSON.parse(
          JSON.stringify({ name: existing.name, formula: existing.formula }),
        ),
        newValues: { deletedAt: new Date().toISOString() },
        ipAddress: ipAddress ?? null,
      },
    });
  }

  async findKRIs(params: {
    search?: string;
    projectId?: string;
    componentId?: string;
    status?: KRIStatus;
    isActive?: boolean;
    cursor?: string;
    limit?: number;
  }) {
    const result = await kriRepository.findAll(params);
    if (!params.status) return result;
    // Filtro por status se aplica post-query sobre latestMeasurement
    const filtered = result.items.filter(
      (k) => k.latestMeasurement?.status === params.status,
    );
    return { ...result, items: filtered, totalCount: filtered.length };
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
  ) {
    const kri = await kriRepository.findById(kriId);
    if (!kri) throw AppError.notFound('KRI no encontrado');
    if (!kri.isActive) throw AppError.badRequest('No se pueden registrar mediciones en un KRI inactivo');

    const status = computeKRIStatus(dto.value, kri.greenMax, kri.yellowMax);

    const measurement = await kriRepository.createMeasurement({
      kriId,
      value: dto.value,
      status,
      calculatedAt: dto.calculatedAt,
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE',
        entityType: 'KRIHistory',
        entityId: measurement.id,
        newValues: JSON.parse(
          JSON.stringify({ kriId, value: dto.value, status }),
        ),
        ipAddress: ipAddress ?? null,
      },
    });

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

  async getHistory(kriId: string, query: HistoryQueryInput) {
    const kri = await kriRepository.findById(kriId);
    if (!kri) throw AppError.notFound('KRI no encontrado');
    return kriRepository.findHistory(kriId, query);
  }
}

export const kriService = new KRIService();
