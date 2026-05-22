import type { Writable } from 'node:stream';
import ExcelJS from 'exceljs';

export interface AuditExportRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  userFullName: string | null;
  userEmail: string | null;
  ipAddress: string | null;
  previousValues: unknown;
  newValues: unknown;
  metadata: unknown;
  createdAt: Date;
}

export interface AuditStreamInput {
  generatedAt: Date;
  filters: Record<string, string | undefined>;
  maxRows: number;
  /** Yield rows en batches. El iterador define el orden y volumen. */
  rowIterator: AsyncIterable<AuditExportRow[]>;
}

const NAVY = 'FF1B3A5C';

const ACTION_LABELS: Record<string, string> = {
  CREATE: 'Crear',
  UPDATE: 'Actualizar',
  DELETE: 'Eliminar',
  LOGIN: 'Inicio sesión',
  LOGOUT: 'Cierre sesión',
  LOGIN_FAILED: 'Login fallido',
  ACCOUNT_LOCKED: 'Cuenta bloqueada',
  EXPORT: 'Exportar',
};

/**
 * Streaming XLSX export. Escribe directo al Writable (response) usando
 * ExcelJS.stream.xlsx.WorkbookWriter. Memoria pico: 1 batch ~500 rows
 * en lugar de N rows completas.
 */
export async function streamAuditExportXlsx(
  out: Writable,
  input: AuditStreamInput,
): Promise<{ rowCount: number; truncated: boolean }> {
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: out,
    useStyles: true,
  });
  wb.creator = 'Delta Consult';
  wb.created = new Date();

  // ── Hoja Información ─────────────────────────────────────────────────
  const meta = wb.addWorksheet('Información');
  meta.columns = [{ width: 28 }, { width: 60 }];
  meta.addRow(['Exportación de Registro de Auditoría', '']).commit();
  meta.addRow([]).commit();
  meta.addRow(['Generado el', input.generatedAt.toLocaleString('es-BO')]).commit();
  meta.addRow(['Límite de filas', input.maxRows]).commit();
  meta.addRow([]).commit();
  meta.addRow(['Filtros aplicados', '']).commit();
  for (const [k, v] of Object.entries(input.filters)) {
    if (v) meta.addRow([`  ${k}`, v]).commit();
  }
  meta.commit();

  // ── Hoja Registros ───────────────────────────────────────────────────
  const ws = wb.addWorksheet('Registros');
  ws.columns = [
    { header: 'Fecha', key: 'createdAt', width: 22 },
    { header: 'Usuario', key: 'user', width: 28 },
    { header: 'Email', key: 'email', width: 32 },
    { header: 'Acción', key: 'action', width: 16 },
    { header: 'Entidad', key: 'entityType', width: 22 },
    { header: 'ID Entidad', key: 'entityId', width: 38 },
    { header: 'IP', key: 'ip', width: 16 },
    { header: 'Valores previos', key: 'prev', width: 50 },
    { header: 'Valores nuevos', key: 'next', width: 50 },
    { header: 'Metadatos', key: 'meta', width: 40 },
  ];
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  header.commit();

  let rowCount = 0;
  for await (const batch of input.rowIterator) {
    for (const r of batch) {
      ws.addRow({
        createdAt: r.createdAt.toLocaleString('es-BO'),
        user: r.userFullName ?? '—',
        email: r.userEmail ?? '—',
        action: ACTION_LABELS[r.action] ?? r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        ip: r.ipAddress ?? '—',
        prev: r.previousValues ? JSON.stringify(r.previousValues) : '',
        next: r.newValues ? JSON.stringify(r.newValues) : '',
        meta: r.metadata ? JSON.stringify(r.metadata) : '',
      }).commit();
      rowCount++;
    }
  }
  ws.commit();
  await wb.commit();

  return { rowCount, truncated: rowCount >= input.maxRows };
}
