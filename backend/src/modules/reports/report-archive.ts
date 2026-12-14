import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../../config/prisma.js';
import { logger } from '../../shared/utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVE_DIR = path.resolve(__dirname, '../../../../reports-archive');

/** Ventana de deduplicación: misma (tipo, proyecto, sha256) dentro de 24h no se re-archiva. */
export const ARCHIVE_DEDUP_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface ArchiveInput {
  buffer: Buffer;
  fileName: string;
  format: 'pdf' | 'xlsx';
  type: string;
  projectId?: string | null;
  userId: string;
}

/** Claves en vuelo (mismo proceso) → evita doble archivado por GETs simultáneos. */
const inFlight = new Set<string>();

/**
 * Persiste una copia del informe emitido + checksum en `ReportRecord` (historial/versionado).
 *
 * - Fire-and-forget: retorna de inmediato; el archivado corre en segundo plano y NO
 *   retrasa la descarga (errores → log).
 * - Deduplicación: si ya existe un ReportRecord con el mismo (type, projectId, sha256)
 *   en las últimas 24h, no se escribe una copia idéntica.
 */
export function archiveReport(input: ArchiveInput): Promise<void> {
  void doArchive(input).catch((err: unknown) => {
    logger.error('report-archive: failed', {
      type: input.type,
      projectId: input.projectId ?? null,
      error: err instanceof Error ? err.message : String(err),
    });
  });
  return Promise.resolve();
}

/** Implementación awaitable (exportada para tests). Retorna true si archivó, false si deduplicó. */
export async function doArchive(input: ArchiveInput): Promise<boolean> {
  const checksum = createHash('sha256').update(input.buffer).digest('hex');
  const projectId = input.projectId ?? null;
  const key = `${input.type}|${projectId ?? '-'}|${checksum}`;

  if (inFlight.has(key)) return false;
  inFlight.add(key);
  try {
    const duplicate = await prisma.reportRecord.findFirst({
      where: {
        type: input.type,
        projectId,
        checksum,
        createdAt: { gte: new Date(Date.now() - ARCHIVE_DEDUP_WINDOW_MS) },
      },
      select: { id: true },
    });
    if (duplicate) return false;

    await mkdir(ARCHIVE_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const stored = `${stamp}_${checksum.slice(0, 8)}_${input.fileName}`;
    const fullPath = path.join(ARCHIVE_DIR, stored);
    await writeFile(fullPath, input.buffer);

    try {
      await prisma.reportRecord.create({
        data: {
          projectId,
          type: input.type,
          format: input.format,
          fileName: input.fileName,
          filePath: fullPath,
          sizeBytes: input.buffer.length,
          checksum,
          generatedById: input.userId,
        },
      });
    } catch (err) {
      // Sin registro, la copia en disco queda huérfana → eliminarla
      await unlink(fullPath).catch(() => undefined);
      throw err;
    }
    return true;
  } finally {
    inFlight.delete(key);
  }
}
