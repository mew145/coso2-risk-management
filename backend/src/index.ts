import 'dotenv/config';
// Sentry debe inicializar ANTES de cualquier otro import del app
import { initSentry } from './config/sentry.js';
initSentry();

import { createServer } from 'http';
import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { initSocketIO } from './websocket/socket.js';
import { startJobs, stopScheduler, stopBullMqInfrastructure } from './jobs/index.js';
import { logger } from './shared/utils/logger.js';

const httpServer = createServer(app);

initSocketIO(httpServer);

httpServer.listen(env.PORT, () => {
  logger.info('backend started', { port: env.PORT, env: env.NODE_ENV });
  if (env.NODE_ENV !== 'test') {
    startJobs();
  }
});

// ── Graceful shutdown ──────────────────────────────────────────────────────
// Docker restart=always envía SIGTERM. Cleanup ordenado evita:
// - conexiones DB colgando (max_connections agotado tras varios restarts)
// - jobs interrumpidos a mitad
// - WebSocket clients sin notificación de cierre
// - locks de migración bloqueando próximo deploy

let shuttingDown = false;
const SHUTDOWN_TIMEOUT_MS = 15_000;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    logger.warn('shutdown: already in progress, ignoring duplicate signal', { signal });
    return;
  }
  shuttingDown = true;
  logger.info('shutdown: graceful start', { signal });

  // Forzar exit si cleanup tarda demasiado (evita zombie process)
  const forceExitTimer = setTimeout(() => {
    logger.error('shutdown: timeout exceeded, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  try {
    // 1. Dejar de aceptar conexiones HTTP nuevas, drenar las activas
    await new Promise<void>((resolve) => {
      httpServer.close((err) => {
        if (err) logger.warn('shutdown: http close error', { error: err.message });
        else logger.info('shutdown: http server closed');
        resolve();
      });
    });

    // 2. Detener scheduler (jobs cron)
    stopScheduler();
    logger.info('shutdown: scheduler stopped');

    // 3. Cerrar BullMQ worker + queue + Redis connection dedicada
    await stopBullMqInfrastructure();
    logger.info('shutdown: bullmq stopped');

    // 4. Desconectar Prisma
    await prisma.$disconnect();
    logger.info('shutdown: prisma disconnected');

    logger.info('shutdown: complete, exiting cleanly');
    clearTimeout(forceExitTimer);
    process.exit(0);
  } catch (err) {
    logger.error('shutdown: error during cleanup', {
      error: err instanceof Error ? err.message : String(err),
    });
    clearTimeout(forceExitTimer);
    process.exit(1);
  }
}

process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
process.on('SIGINT', () => { void shutdown('SIGINT'); });

// Promise rejections sin handler → log + shutdown ordenado
process.on('unhandledRejection', (reason) => {
  logger.error('unhandledRejection', {
    reason: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined,
  });
});

process.on('uncaughtException', (err) => {
  logger.error('uncaughtException', { error: err.message, stack: err.stack });
  void shutdown('uncaughtException');
});
