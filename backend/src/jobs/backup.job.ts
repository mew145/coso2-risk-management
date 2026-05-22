import { spawn } from 'node:child_process';
import { statSync, existsSync, mkdirSync, createWriteStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { logger } from '../shared/utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKUPS_DIR = path.resolve(__dirname, '../../../backups');
const RETENTION_DAYS = 30;

interface DbConn {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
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

async function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function pruneOldBackups(): Promise<number> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const old = await prisma.backupRecord.findMany({
    where: { createdAt: { lt: cutoff }, type: 'automatic' },
    select: { id: true, filePath: true },
  });

  let removed = 0;
  for (const b of old) {
    try {
      if (existsSync(b.filePath)) {
        await import('node:fs/promises').then((fs) => fs.unlink(b.filePath));
      }
      await prisma.backupRecord.delete({ where: { id: b.id } });
      removed++;
    } catch (err) {
      logger.warn('backup: prune failed', { id: b.id, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return removed;
}

/**
 * Backup automático diario:
 * - Ejecuta pg_dump del DATABASE_URL
 * - Guarda comprimido en /backups/
 * - Registra en BackupRecord con sha256
 * - Limpia backups >30 días
 *
 * Requiere: pg_dump disponible en PATH (instalar postgresql-client en el container).
 */
export async function runBackupJob(): Promise<void> {
  if (!existsSync(BACKUPS_DIR)) {
    mkdirSync(BACKUPS_DIR, { recursive: true });
  }

  const systemUserId = await findSystemUserId();
  if (!systemUserId) {
    logger.warn('backup: skip — no ADMIN user found for createdById');
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const conn = parseDatabaseUrl(env.DATABASE_URL);
  const filename = `coso2_${conn.database}_${stamp}.sql.gz`;
  const fullPath = path.join(BACKUPS_DIR, filename);

  await new Promise<void>((resolve, reject) => {
    // pg_dump | gzip → file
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
    gzip.stdout.pipe(out);

    let pgErr = '';
    pgDump.stderr.on('data', (c) => { pgErr += c.toString(); });

    let gzErr = '';
    gzip.stderr.on('data', (c) => { gzErr += c.toString(); });

    pgDump.on('error', (e) => reject(new Error(`pg_dump spawn error: ${e.message}`)));
    gzip.on('error', (e) => reject(new Error(`gzip spawn error: ${e.message}`)));

    out.on('finish', () => {
      if (pgDump.exitCode !== 0) {
        return reject(new Error(`pg_dump exited ${pgDump.exitCode}: ${pgErr}`));
      }
      if (gzip.exitCode !== 0) {
        return reject(new Error(`gzip exited ${gzip.exitCode}: ${gzErr}`));
      }
      resolve();
    });
    out.on('error', reject);
  });

  const stats = statSync(fullPath);
  const checksum = await sha256File(fullPath);

  await prisma.backupRecord.create({
    data: {
      type: 'automatic',
      filePath: fullPath,
      sizeBytes: stats.size,
      status: 'COMPLETED',
      createdById: systemUserId,
    },
  });

  const removed = await pruneOldBackups();
  logger.info('backup: completed', {
    filename,
    sizeMB: (stats.size / 1024 / 1024).toFixed(2),
    checksum: checksum.slice(0, 16),
    pruned: removed,
  });
}
