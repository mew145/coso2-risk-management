import type { Writable } from 'node:stream';
import type { AuditExportRow } from './audit-export-xlsx.js';

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = typeof value === 'string' ? value : JSON.stringify(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowToLine(r: AuditExportRow): string {
  return [
    csvEscape(r.createdAt.toISOString()),
    csvEscape(r.userFullName ?? ''),
    csvEscape(r.userEmail ?? ''),
    csvEscape(r.action),
    csvEscape(r.entityType),
    csvEscape(r.entityId),
    csvEscape(r.ipAddress ?? ''),
    csvEscape(r.previousValues ?? ''),
    csvEscape(r.newValues ?? ''),
    csvEscape(r.metadata ?? ''),
  ].join(',');
}

/**
 * Streaming CSV export. Escribe directo al Writable line-by-line.
 * Incluye BOM UTF-8 para que Excel reconozca el encoding.
 */
export async function streamAuditExportCsv(
  out: Writable,
  rowIterator: AsyncIterable<AuditExportRow[]>,
): Promise<number> {
  const headers = [
    'Fecha', 'Usuario', 'Email', 'Accion', 'Entidad', 'IDEntidad', 'IP',
    'ValoresPrevios', 'ValoresNuevos', 'Metadatos',
  ];

  // BOM + header
  out.write('﻿' + headers.join(',') + '\r\n');

  let count = 0;
  for await (const batch of rowIterator) {
    for (const r of batch) {
      out.write(rowToLine(r) + '\r\n');
      count++;
    }
  }
  return count;
}
