import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import path from 'path';
import rateLimit from 'express-rate-limit';
import passport from 'passport';

import { env } from './config/env.js';
import { corsOptions } from './config/cors.js';
import { prisma } from './config/prisma.js';
import { getRedisClient } from './config/redis.js';
import { globalErrorHandler } from './shared/errors/appError.js';
import { successResponse } from './shared/dto/response.dto.js';
import { metricsMiddleware, metricsHandler } from './config/metrics.js';
import { requestContextMiddleware } from './middleware/requestContext.middleware.js';
import nodemailer from 'nodemailer';
import { authRouter } from './modules/auth/auth.routes.js';
import { userRouter } from './modules/users/user.routes.js';
import { clientRouter } from './modules/projects/client.routes.js';
import { projectRouter } from './modules/projects/project.routes.js';
import { questionnaireRouter } from './modules/questionnaires/questionnaire.routes.js';
import { statsRouter } from './modules/stats/stats.routes.js';
import { expertRouter } from './modules/expert/expert.routes.js';
import { riskRouter } from './modules/risks/risk.routes.js';
import { kriRouter } from './modules/kri/kri.routes.js';
import { reportRouter } from './modules/reports/report.routes.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { expertAdminRouter } from './modules/expert-admin/expert-admin.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { fileRouter } from './modules/files/file.routes.js';
import { notificationRouter } from './modules/notifications/notification.routes.js';
import { deficiencyRouter } from './modules/deficiencies/deficiency.routes.js';
import { samplingRouter } from './modules/sampling/sampling.routes.js';
import { backupRouter } from './modules/backup/backup.routes.js';
import { reportTemplateRouter } from './modules/report-templates/report-template.routes.js';
import { objectiveRouter } from './modules/objectives/objective.routes.js';
import { appetiteRouter } from './modules/appetite/appetite.routes.js';
import { riskEventRouter } from './modules/risk-events/risk-event.routes.js';
import { UPLOADS_DIR } from './config/storage.js';

export const app: Express = express();
// Detrás de nginx (1 salto): req.ip = IP real del cliente para rate limiting y AuditLog.ipAddress
app.set('trust proxy', 1);

// E2E/CI: DISABLE_RATE_LIMIT=true desactiva limiters para suites deterministas.
// NUNCA setear en producción. El test de rate-limit (04-rbac-idor) se auto-salta
// cuando esto está activo (ver e2e/tests/04).
const rateLimitDisabled = env.NODE_ENV === 'test' || process.env['DISABLE_RATE_LIMIT'] === 'true';

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => rateLimitDisabled,
  message: { success: false, data: null, message: 'Demasiadas solicitudes, intente más tarde', errors: [] },
});

// Security middleware
app.use(
  helmet({
    hsts: env.NODE_ENV === 'production'
      ? { maxAge: 31536000, includeSubDomains: true, preload: true }
      : false,
    contentSecurityPolicy: env.NODE_ENV === 'production',
  }),
);
app.use(cors(corsOptions));
app.use(globalLimiter);
// Limits anti-DoS: payload bombs no debe consumir RAM del server
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
// Contexto por request (AsyncLocalStorage) para auditoría enriquecida
app.use(requestContextMiddleware);
app.use(passport.initialize());

// Métricas Prometheus: instrumentar toda request antes de routes
app.use(metricsMiddleware);

// Endpoint /metrics (auth opcional via METRICS_TOKEN env)
app.get('/metrics', (req, res) => { void metricsHandler(req, res); });

// Solo los avatares se sirven como estáticos públicos. La evidencia (uploads/evidence)
// NO se expone: se descarga vía GET /api/v1/files/:id/download (auth + tenancy).
// Cross-Origin-Resource-Policy cross-origin para que el frontend (otro puerto) cargue imágenes.
app.use('/uploads/avatars', (_req, res, next) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
  next();
}, express.static(path.join(UPLOADS_DIR, 'avatars'), {
  dotfiles: 'deny',
  index: false,
  setHeaders: (res) => {
    res.setHeader('Content-Disposition', 'inline');
  },
}));

// Health check — verifica todos los componentes críticos
app.get('/api/v1/health', async (_req, res) => {
  const checks = {
    db: 'pending' as 'ok' | 'error' | 'pending',
    redis: 'pending' as 'ok' | 'error' | 'skip' | 'pending',
    smtp: 'pending' as 'ok' | 'error' | 'skip' | 'pending',
  };

  // DB check
  try {
    await prisma.$executeRaw`SELECT 1`;
    checks.db = 'ok';
  } catch {
    checks.db = 'error';
  }

  // Redis check
  try {
    const redis = getRedisClient();
    const result = await Promise.race([
      redis.ping(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
    ]);
    checks.redis = result === 'PONG' ? 'ok' : 'error';
  } catch {
    checks.redis = 'error';
  }

  // SMTP check (skip si no está configurado)
  if (!env.SMTP_HOST) {
    checks.smtp = 'skip';
  } else {
    try {
      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
        connectionTimeout: 2000,
      });
      await transporter.verify();
      checks.smtp = 'ok';
    } catch {
      checks.smtp = 'error';
    }
  }

  // DB error = degraded crítico. Redis/SMTP = warning (no rompe la app).
  const isHealthy = checks.db === 'ok';
  const status = isHealthy ? 'ok' : 'degraded';

  if (isHealthy) {
    res.json(successResponse({ status, ...checks }, 'Sistema COSO II funcionando'));
  } else {
    res.status(503).json({
      success: false,
      data: { status, ...checks },
      message: 'Sistema degradado',
      errors: [],
    });
  }
});

// API routes
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', userRouter);
app.use('/api/v1/clients', clientRouter);
app.use('/api/v1/projects', projectRouter);
app.use('/api/v1/questionnaires', questionnaireRouter);
app.use('/api/v1/stats', statsRouter);
app.use('/api/v1/expert', expertRouter);
app.use('/api/v1/risks', riskRouter);
app.use('/api/v1/kri', kriRouter);
app.use('/api/v1/reports', reportRouter);
app.use('/api/v1/audit', auditRouter);
app.use('/api/v1/expert-admin', expertAdminRouter);
app.use('/api/v1/dashboard', dashboardRouter);
app.use('/api/v1/files', fileRouter);
app.use('/api/v1/notifications', notificationRouter);
app.use('/api/v1/deficiencies', deficiencyRouter);
app.use('/api/v1/sampling', samplingRouter);
app.use('/api/v1/backups', backupRouter);
app.use('/api/v1/report-templates', reportTemplateRouter);
app.use('/api/v1/objectives', objectiveRouter);
app.use('/api/v1/appetite', appetiteRouter);
app.use('/api/v1/risk-events', riskEventRouter);

// Global error handler (must be last)
app.use(globalErrorHandler);
