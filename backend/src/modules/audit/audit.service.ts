import { AppError } from '../../shared/errors/appError.js';
import { auditLogRepository, type AuditLogFilters } from './audit.repository.js';
import type { AuditLogQueryInput } from './audit.dto.js';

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
}

export const auditLogService = new AuditLogService();
