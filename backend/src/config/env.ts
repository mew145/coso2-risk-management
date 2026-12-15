import { z } from 'zod';
import 'dotenv/config';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  // OAuth
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().optional(),
  MICROSOFT_CLIENT_ID: z.string().optional(),
  MICROSOFT_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_CALLBACK_URL: z.string().optional(),
  LINKEDIN_CLIENT_ID: z.string().optional(),
  LINKEDIN_CLIENT_SECRET: z.string().optional(),
  LINKEDIN_CALLBACK_URL: z.string().optional(),
  // Email
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default('noreply@deltaconsult.bo'),
  // Observability
  SENTRY_DSN: z.string().optional(),
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.1),
  RELEASE: z.string().optional(), // git SHA o tag para correlation
  METRICS_TOKEN: z.string().optional(), // bearer requerido en /metrics
  // Backups: clave pública X25519 (base64 SPKI) del destinatario. Si ausente → backup sin cifrar.
  BACKUP_PUBLIC_KEY: z.string().optional(),
  // Directorio local de backups. Default: <cwd>/backups (backend/ en local, /app/backups en Docker).
  BACKUPS_DIR: z.string().optional(),
  // Backups offsite (S3-compatible: AWS S3, Backblaze B2, Cloudflare R2, MinIO). Todos opcionales:
  // si falta cualquiera, el upload offsite se omite (solo copia local).
  BACKUP_S3_ENDPOINT: z.string().optional(), // host sin esquema, ej: s3.us-east-1.amazonaws.com
  BACKUP_S3_REGION: z.string().default('us-east-1'),
  BACKUP_S3_BUCKET: z.string().optional(),
  BACKUP_S3_ACCESS_KEY: z.string().optional(),
  BACKUP_S3_SECRET_KEY: z.string().optional(),
  BACKUP_S3_PREFIX: z.string().default('coso2-backups/'),
});

/**
 * Endurecimiento de producción. Solo aplica con NODE_ENV=production: dev y test (vitest) no se ven
 * afectados. Falla el arranque (exit 1) si la configuración es insegura.
 */
const productionSchema = envSchema.superRefine((cfg, ctx) => {
  if (cfg.NODE_ENV !== 'production') return;

  const issue = (path: string, message: string) =>
    ctx.addIssue({ code: 'custom', path: [path], message });

  if (cfg.JWT_SECRET.length < 32) issue('JWT_SECRET', 'En producción debe tener al menos 32 caracteres');
  if (cfg.JWT_REFRESH_SECRET.length < 32) {
    issue('JWT_REFRESH_SECRET', 'En producción debe tener al menos 32 caracteres');
  }
  if (cfg.JWT_SECRET === cfg.JWT_REFRESH_SECRET) {
    issue('JWT_REFRESH_SECRET', 'Debe ser distinto de JWT_SECRET');
  }

  let frontendUrl: URL | null = null;
  try {
    frontendUrl = new URL(cfg.FRONTEND_URL);
  } catch {
    issue('FRONTEND_URL', 'URL inválida');
  }
  if (frontendUrl && frontendUrl.protocol !== 'https:') {
    issue('FRONTEND_URL', 'En producción debe usar https://');
  }

  if (!cfg.BACKUP_PUBLIC_KEY?.trim()) {
    issue('BACKUP_PUBLIC_KEY', 'Requerida en producción: los backups deben ir cifrados (node scripts/backup-genkey.mjs)');
  }

  try {
    const redisUrl = new URL(cfg.REDIS_URL);
    if (!redisUrl.password) {
      issue('REDIS_URL', 'En producción Redis requiere password (redis://:PASSWORD@host:6379)');
    }
  } catch {
    issue('REDIS_URL', 'URL inválida');
  }
});

const parsed = productionSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Variables de entorno inválidas:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
