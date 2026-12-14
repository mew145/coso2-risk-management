import { spawn } from 'node:child_process';
import { statSync, existsSync, mkdirSync, createWriteStream, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { logger } from '../shared/utils/logger.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { ALGORITHM, X25519GcmEncrypt } from '../shared/utils/backup-crypto.js';
import { uploadFileToS3Safe, offsiteConfigured } from '../shared/utils/s3-upload.js';
import type { Prisma } from '../generated/prisma/client.js';

// Directorio de backups. Configurable vía env BACKUPS_DIR; por defecto <raíz backend>/backups
// (process.cwd(): `backend/` en local, `/app` en el contenedor → coincide con el volumen /app/backups).
export const BACKUPS_DIR = path.resolve(env.BACKUPS_DIR ?? path.join(process.cwd(), 'backups'));

// Retención GFS: 7 diarios · 4 semanales (domingo) · 12 mensuales (día 1).
const KEEP_DAILY = 7;
const KEEP_WEEKLY = 4;
const KEEP_MONTHLY = 12;
// Backups manuales: cap simple para que no crezcan sin límite en disco.
const KEEP_MANUAL = 10;

interface DbConn {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
}

/** Registro de backup recién creado (lo que recibe el hook de auditoría). */
export interface CreatedBackupRecord {
  id: string;
  type: string;
  encrypted: boolean;
  sizeBytes: number;
}

interface RunBackupOptions {
  type?: 'manual' | 'automatic';
  userId?: string; // quién dispara (manual); si falta se usa el primer ADMIN
  /**
   * Hook ejecutado DENTRO de la misma transacción que crea el BackupRecord
   * (p.ej. writeAuditLog con `{ tx }`). Si falla, el registro no se persiste
   * y el archivo generado se elimina → registro + AuditLog atómicos.
   */
  onRecorded?: (tx: Prisma.TransactionClient, record: CreatedBackupRecord) => Promise<void>;
}

function parseDatabaseUrl(url: string): DbConn {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: u.port || '5432',
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ''),
  };
}

async function findSystemUserId(): Promise<string | null> {
  const admin = await prisma.user.findFirst({
    where: { role: 'ADMIN', isActive: true, deletedAt: null },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  return admin?.id ?? null;
}

async function listAdminIds(): Promise<string[]> {
  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', isActive: true, deletedAt: null },
    select: { id: true },
  });
  return admins.map((a) => a.id);
}

async function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Retención GFS sobre backups automáticos: conserva los últimos `KEEP_DAILY` diarios,
 * `KEEP_WEEKLY` del domingo y `KEEP_MONTHLY` del día 1. El resto se elimina (archivo + registro).
 */
interface PrunableBackup {
  id: string;
  filePath: string;
  createdAt: Date;
}

async function deleteBackups(records: PrunableBackup[]): Promise<number> {
  let removed = 0;
  for (const r of records) {
    try {
      if (existsSync(r.filePath)) {
        await import('node:fs/promises').then((fs) => fs.unlink(r.filePath));
      }
      await prisma.backupRecord.delete({ where: { id: r.id } });
      removed++;
    } catch (err) {
      logger.warn('backup: prune failed', { id: r.id, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return removed;
}

async function pruneOldBackups(): Promise<number> {
  // ── Automáticos: política GFS ──
  const autos = await prisma.backupRecord.findMany({
    where: { type: 'automatic' },
    select: { id: true, filePath: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  const keep = new Set<string>();
  const daily: string[] = [];
  const weekly: string[] = [];
  const monthly: string[] = [];

  for (const r of autos) {
    if (daily.length < KEEP_DAILY) daily.push(r.id);
    if (r.createdAt.getDay() === 0 && weekly.length < KEEP_WEEKLY) weekly.push(r.id);
    if (r.createdAt.getDate() === 1 && monthly.length < KEEP_MONTHLY) monthly.push(r.id);
  }
  [...daily, ...weekly, ...monthly].forEach((id) => keep.add(id));

  // ── Manuales: cap a los KEEP_MANUAL más recientes (evita crecimiento ilimitado) ──
  const manuals = await prisma.backupRecord.findMany({
    where: { type: 'manual' },
    select: { id: true, filePath: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  const manualStale = manuals.slice(KEEP_MANUAL);

  const autoStale = autos.filter((r) => !keep.has(r.id));
  return deleteBackups([...autoStale, ...manualStale]);
}

async function alertAdmins(type: string, title: string, message: string): Promise<void> {
  try {
    const adminIds = await listAdminIds();
    await Promise.all(
      adminIds.map((id) =>
        notificationService.notifyUser(id, type, title, message, { at: new Date().toISOString() }),
      ),
    );
  } catch (err) {
    logger.error('backup: failed to alert admins', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// Dead-man switch: si el último backup COMPLETADO supera este umbral, algo falló silenciosamente.
// 24h del ciclo diario + 2h de gracia tras la corrida de las 06:00 UTC.
const STALE_BACKUP_HOURS = 26;

/**
 * Watchdog de respaldos. Corre a diario; si no hay backup COMPLETADO reciente,
 * alerta a los ADMIN (el job de backup pudo no ejecutarse: cron caído, proceso muerto, etc.).
 */
export async function runBackupWatchdogJob(): Promise<void> {
  const latest = await prisma.backupRecord.findFirst({
    where: { status: 'COMPLETED' },
    select: { createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  const hours = latest ? (Date.now() - latest.createdAt.getTime()) / 36e5 : Infinity;

  if (!latest || hours > STALE_BACKUP_HOURS) {
    const detail = latest
      ? `El último respaldo COMPLETADO tiene ${hours.toFixed(1)} h de antigüedad (límite ${STALE_BACKUP_HOURS} h).`
      : 'No existe ningún respaldo COMPLETADO registrado.';
    logger.error('backup-watchdog: stale', { hours: latest ? Number(hours.toFixed(1)) : null });
    await alertAdmins(
      'BACKUP_MISSING',
      'Respaldos sin ejecutarse',
      `Dead-man switch: ${detail} Verifica el scheduler/cron del servidor.`,
    );
  } else {
    logger.info('backup-watchdog: ok', { hours: Number(hours.toFixed(1)) });
  }
}

/**
 * Backup de la base de datos:
 * - `pg_dump | gzip` y, si hay `BACKUP_PUBLIC_KEY`, lo cifra con X25519+AES-256-GCM (.enc).
 * - Registra en `BackupRecord` con `checksum` (sha256 del archivo final), `encrypted`, `algorithm`.
 * - Retención GFS sobre backups automáticos.
 * - Ante fallo: notifica a los ADMIN.
 *
 * Requiere: `pg_dump` y `gzip` disponibles en PATH.
 */
export async function runBackupJob(opts: RunBackupOptions = {}): Promise<void> {
  const type = opts.type ?? 'automatic';

  try {
    if (!existsSync(BACKUPS_DIR)) {
      mkdirSync(BACKUPS_DIR, { recursive: true });
    }

    const systemUserId = opts.userId ?? (await findSystemUserId());
    if (!systemUserId) {
      logger.warn('backup: skip — no ADMIN user found for createdById');
      return;
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const conn = parseDatabaseUrl(env.DATABASE_URL);
    const encrypt = !!env.BACKUP_PUBLIC_KEY;
    if (!encrypt) {
      logger.warn('backup: BACKUP_PUBLIC_KEY ausente — el respaldo NO será cifrado');
    }
    const filename = `coso2_${conn.database}_${stamp}.sql.gz${encrypt ? '.enc' : ''}`;
    const fullPath = path.join(BACKUPS_DIR, filename);

    await new Promise<void>((resolve, reject) => {
      const pgDump = spawn(
        'pg_dump',
        [
          '--host', conn.host,
          '--port', conn.port,
          '--username', conn.user,
          '--dbname', conn.database,
          '--no-password',
          '--format=plain',
          '--no-owner',
          '--no-privileges',
        ],
        {
          env: { ...process.env, PGPASSWORD: conn.password },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );

      const gzip = spawn('gzip', ['-c'], { stdio: ['pipe', 'pipe', 'pipe'] });
      pgDump.stdout.pipe(gzip.stdin);

      const out = createWriteStream(fullPath);

      // gzip.stdout → [cifrado opcional] → archivo (pipeline maneja backpressure + errores)
      const sink = encrypt
        ? pipeline(gzip.stdout, new X25519GcmEncrypt(env.BACKUP_PUBLIC_KEY!), out)
        : pipeline(gzip.stdout, out);

      let pgErr = '';
      pgDump.stderr.on('data', (c) => { pgErr += c.toString(); });
      let gzErr = '';
      gzip.stderr.on('data', (c) => { gzErr += c.toString(); });

      pgDump.on('error', (e) => reject(new Error(`pg_dump spawn error: ${e.message}`)));
      gzip.on('error', (e) => reject(new Error(`gzip spawn error: ${e.message}`)));

      sink
        .then(() => {
          if (pgDump.exitCode !== 0) {
            return reject(new Error(`pg_dump exited ${pgDump.exitCode}: ${pgErr}`));
          }
          if (gzip.exitCode !== 0) {
            return reject(new Error(`gzip exited ${gzip.exitCode}: ${gzErr}`));
          }
          resolve();
        })
        .catch(reject);
    });

    const stats = statSync(fullPath);
    const checksum = await sha256File(fullPath);

    const recordData = {
      type,
      filePath: fullPath,
      sizeBytes: stats.size,
      status: 'COMPLETED',
      checksum,
      encrypted: encrypt,
      algorithm: encrypt ? ALGORITHM : null,
      createdById: systemUserId,
    };
    const recordSelect = { id: true, type: true, encrypted: true, sizeBytes: true } as const;
    if (opts.onRecorded) {
      // Registro + auditoría del llamador en UNA transacción (atomicidad COSO)
      const onRecorded = opts.onRecorded;
      try {
        await prisma.$transaction(async (tx) => {
          const record = await tx.backupRecord.create({ data: recordData, select: recordSelect });
          await onRecorded(tx, record);
        });
      } catch (txErr) {
        // Sin registro ni auditoría: no dejar un archivo huérfano en disco
        try {
          unlinkSync(fullPath);
        } catch {
          /* ignorar: el error original es el relevante */
        }
        throw txErr;
      }
    } else {
      await prisma.backupRecord.create({ data: recordData });
    }

    // Offsite best-effort: el backup local ya está registrado; subir es defensa extra.
    let offsite = false;
    if (offsiteConfigured()) {
      offsite = await uploadFileToS3Safe(fullPath, filename);
      if (!offsite) {
        await alertAdmins(
          'BACKUP_FAILED',
          'Respaldo offsite falló',
          `El respaldo local se generó pero la subida offsite de ${filename} falló. Revisa credenciales S3/conectividad.`,
        );
      }
    }

    const removed = await pruneOldBackups();
    logger.info('backup: completed', {
      filename,
      type,
      encrypted: encrypt,
      offsite,
      sizeMB: (stats.size / 1024 / 1024).toFixed(2),
      checksum: checksum.slice(0, 16),
      pruned: removed,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('backup: failed', { type, error: msg });
    await alertAdmins(
      'BACKUP_FAILED',
      'Fallo en el respaldo de la base de datos',
      `El respaldo (${type}) falló: ${msg}`,
    );
    throw err;
  }
}
