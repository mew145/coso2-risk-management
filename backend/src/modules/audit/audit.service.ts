import type { Response } from 'express';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { auditLogRepository, type AuditLogFilters } from './audit.repository.js';
import type { AuditLogQueryInput, AuditLogExportQueryInput } from './audit.dto.js';
import { streamAuditExportXlsx, type AuditExportRow } from './renderers/audit-export-xlsx.js';
import { streamAuditExportCsv } from './renderers/audit-export-csv.js';

const EXPORT_MAX_ROWS = 50000; // streaming permite mucho más volumen que buffer-in-memory

export class AuditLogService {
  async findAll(query: AuditLogQueryInput) {
    const filters: AuditLogFilters = {
      ...(query.entityType && { entityType: query.entityType }),
      ...(query.action && { action: query.action }),
      ...(query.userId && { userId: query.userId }),
      ...(query.dateFrom && { dateFrom: query.dateFrom }),
      ...(query.dateTo && { dateTo: query.dateTo }),
    };
    return auditLogRepository.findAll(filters, query.cursor, query.limit);
  }

  async findById(id: string) {
    const result = await auditLogRepository.findById(id);
    if (!result) throw AppError.notFound('Registro de auditoría no encontrado');
    return result;
  }

  /**
   * Export streaming: pipea directo al Response sin construir buffer en memoria.
   * Maneja XLSX vía ExcelJS streaming writer + CSV vía line-by-line writes.
   * Memoria pico: ~1 batch (500 rows) en lugar de 50K rows completas.
   */
  async exportLogsStream(
    query: AuditLogExportQueryInput,
    res: Response,
    userId: string,
    ipAddress?: string,
  ): Promise<void> {
    const filters: AuditLogFilters = {
      ...(query.entityType && { entityType: query.entityType }),
      ...(query.action && { action: query.action }),
      ...(query.userId && { userId: query.userId }),
      ...(query.dateFrom && { dateFrom: query.dateFrom }),
      ...(query.dateTo && { dateTo: query.dateTo }),
    };

    const generatedAt = new Date();
    const stamp = generatedAt.toISOString().slice(0, 10);

    // Convertir batches del repository en rows tipadas
    const mapBatch = (
      batch: Awaited<ReturnType<typeof auditLogRepository.findAllForExport>>,
    ): AuditExportRow[] =>
      batch.map((r) => ({
        id: r.id,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        userFullName: r.user?.fullName ?? null,
        userEmail: r.user?.email ?? null,
        ipAddress: r.ipAddress,
        previousValues: r.previousValues,
        newValues: r.newValues,
        metadata: r.metadata,
        createdAt: r.createdAt,
      }));

    async function* rowIterator() {
      for await (const batch of auditLogRepository.streamExport(filters, EXPORT_MAX_ROWS, 500)) {
        yield mapBatch(batch);
      }
    }

    if (query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="auditoria-${stamp}.csv"`);
      const count = await streamAuditExportCsv(res, rowIterator());
      res.end();
      await this._logExport(userId, ipAddress, 'csv', count, filters);
      return;
    }

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="auditoria-${stamp}.xlsx"`);

    const { rowCount } = await streamAuditExportXlsx(res, {
      generatedAt,
      filters: filters as Record<string, string | undefined>,
      maxRows: EXPORT_MAX_ROWS,
      rowIterator: rowIterator(),
    });
    await this._logExport(userId, ipAddress, 'xlsx', rowCount, filters);
  }

  private async _logExport(
    userId: string,
    ipAddress: string | undefined,
    format: string,
    rowCount: number,
    filters: AuditLogFilters,
  ): Promise<void> {
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'EXPORT',
        entityType: 'AuditLog',
        entityId: 'export',
        newValues: { format, rowCount, filters: { ...filters } } as never,
        ipAddress: ipAddress ?? null,
      },
    });
  }
}

export const auditLogService = new AuditLogService();
