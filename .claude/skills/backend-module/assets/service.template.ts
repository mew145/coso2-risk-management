// Placeholders:
//   __Resource__         PascalCase singular   (Risk)
//   __resource__         camelCase singular    (risk)
//   __ResourceLabel__    Spanish singular      (Riesgo)
//   __ResourcesLabel__   Spanish plural        (Riesgos)
//
// AuditLog rule: every mutation (create/update/delete/status change) MUST persist a row
// with previousValues + newValues. The audit trail is a product requirement, not optional.

import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { __resource__Repository, type __Resource__Filters } from './__resource__.repository.js';
import type { Create__Resource__Input, Update__Resource__Input } from './__resource__.dto.js';

export class __Resource__Service {
  async create__Resource__(dto: Create__Resource__Input, userId: string, ipAddress?: string) {
    // CUSTOMIZE: pre-validation (FK existence, business rules) — throw AppError.badRequest if invalid

    const created = await __resource__Repository.create(dto);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE',
        entityType: '__Resource__',
        entityId: created.id,
        newValues: dto as never,
        ipAddress: ipAddress ?? null,
      },
    });

    return created;
  }

  async update__Resource__(id: string, dto: Update__Resource__Input, userId: string, ipAddress?: string) {
    const existing = await __resource__Repository.findById(id);
    if (!existing) {
      throw AppError.notFound('__ResourceLabel__ no encontrado');
    }

    // Diff: only log the fields that actually changed.
    const previousValues: Record<string, unknown> = {};
    const newValues: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined && value !== (existing as Record<string, unknown>)[key]) {
        previousValues[key] = (existing as Record<string, unknown>)[key];
        newValues[key] = value;
      }
    }

    const updated = await __resource__Repository.update(id, dto);

    if (Object.keys(newValues).length > 0) {
      await prisma.auditLog.create({
        data: {
          userId,
          action: 'UPDATE',
          entityType: '__Resource__',
          entityId: id,
          previousValues: previousValues as never,
          newValues: newValues as never,
          ipAddress: ipAddress ?? null,
        },
      });
    }

    return updated;
  }

  async find__Resource__s(filters: __Resource__Filters, cursor?: string, limit = 25) {
    return __resource__Repository.findAll(filters, cursor, limit);
  }

  async findById(id: string) {
    const result = await __resource__Repository.findById(id);
    if (!result) {
      throw AppError.notFound('__ResourceLabel__ no encontrado');
    }
    return result;
  }

  async delete__Resource__(id: string, userId: string, ipAddress?: string) {
    const existing = await __resource__Repository.findById(id);
    if (!existing) {
      throw AppError.notFound('__ResourceLabel__ no encontrado');
    }

    await __resource__Repository.softDelete(id);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'DELETE',
        entityType: '__Resource__',
        entityId: id,
        previousValues: existing as never,
        newValues: { deletedAt: new Date().toISOString() },
        ipAddress: ipAddress ?? null,
      },
    });
  }
}

export const __resource__Service = new __Resource__Service();
