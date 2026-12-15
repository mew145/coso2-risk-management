import type { Response } from 'express';
import { auditLogRepository, type AuditLogFilters } from './audit.repository.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import type { AuditLogQueryInput, AuditLogExportQueryInput } from './audit.dto.js';
import { streamAuditExportXlsx, type AuditExportRow } from './renderers/audit-export-xlsx.js';
import { streamAuditExportCsv } from './renderers/audit-export-csv.js';

const EXPORT_MAX_ROWS = 50000;

function toFilters(q: { entityType?: string; action?: AuditLogFilters['action']; userId?: string; actorEmail?: string; dateFrom?: string; dateTo?: string }): AuditLogFilters {
  return {
    ...(q.entityType && { entityType: q.entityType }),
    ...(q.action && { action: q.action }),
    ...(q.userId && { userId: q.userId }),
    ...(q.actorEmail && { actorEmail: q.actorEmail }),
    ...(q.dateFrom && { dateFrom: q.dateFrom }),
    ...(q.dateTo && { dateTo: q.dateTo }),
  };
}

interface ExportRow {
  id: string; action: string; entityType: string; entityId: string;
  user: { fullName: string; email: string } | null;
  ipAddress: string | null; previousValues: unknown; newValues: unknown; metadata: unknown; createdAt: Date;
}

export class AuditLogService {
  async findAll(query: AuditLogQueryInput) {
    return auditLogRepository.findAll(toFilters(query), query.cursor, query.limit);
  }

  async findById(id: string) {
    const result = await auditLogRepository.findById(id);
    if (!result) throw AppError.notFound('Registro de auditoría no encontrado');
    return result;
  }

  async getEntityHistory(entityType: string, entityId: string, cursor?: string, limit?: number) {
    return auditLogRepository.findByEntity(entityType, entityId, cursor, limit);
  }

  /** Verifica la integridad de la cadena de hashes (solo lectura, no escribe). */
  async verify() {
    return auditLogRepository.verifyChain();
  }

  async getStats(dateFrom?: string, dateTo?: string) {
    const [stats, integrity] = await Promise.all([
      auditLogRepository.stats(dateFrom, dateTo),
      auditLogRepository.verifyChain(),
    ]);
    return { ...stats, integrity };
  }

  async exportLogsStream(
    query: AuditLogExportQueryInput,
    res: Response,
    userId: string,
    ipAddress?: string,
  ): Promise<void> {
    const filters = toFilters(query);
    const generatedAt = new Date();
    const stamp = generatedAt.toISOString().slice(0, 10);

    const mapBatch = (batch: ExportRow[]): AuditExportRow[] =>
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
        yield mapBatch(batch as unknown as ExportRow[]);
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

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="auditoria-${stamp}.xlsx"`);
    const { rowCount } = await streamAuditExportXlsx(res, {
      generatedAt,
      filters: filters as Record<string, string | undefined>,
      maxRows: EXPORT_MAX_ROWS,
      rowIterator: rowIterator(),
    });
    await this._logExport(userId, ipAddress, 'xlsx', rowCount, filters);
  }

  private async _logExport(userId: string, ipAddress: string | undefined, format: string, rowCount: number, filters: AuditLogFilters): Promise<void> {
    // EXPORT es acción encadenada → pasa por writeAuditLog (seq/hash).
    await writeAuditLog({
      userId,
      action: 'EXPORT',
      entityType: 'AuditLog',
      entityId: 'export',
      newValues: { format, rowCount, filters: { ...filters } },
      ipAddress: ipAddress ?? null,
    });
  }
}

export const auditLogService = new AuditLogService();
