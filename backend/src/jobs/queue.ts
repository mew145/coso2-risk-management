import { Queue, Worker, type Job } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../shared/utils/logger.js';

/**
 * BullMQ setup: queue + worker para jobs asíncronos.
 * Usa Redis dedicado (BullMQ requiere maxRetriesPerRequest=null).
 *
 * Jobs registrados:
 * - `diagnose:compute` — ejecuta motor experto en background al aprobar instancia
 */

// Conexión dedicada para BullMQ (requiere maxRetriesPerRequest=null para blocking commands)
let bullmqConnection: Redis | null = null;
function getBullMqConnection(): Redis {
  if (!bullmqConnection) {
    bullmqConnection = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
    });
    // Sin handler, ioredis emite "Unhandled error event" y ensucia logs/proceso cuando Redis no está
    bullmqConnection.on('error', (err) => {
      logger.warn('bullmq redis: error de conexión', { message: err.message });
    });
  }
  return bullmqConnection;
}

// ── Queue de diagnósticos ────────────────────────────────────────────────────

export interface DiagnoseJobData {
  instanceId: string;
  userId: string;
}

let diagnoseQueue: Queue<DiagnoseJobData> | null = null;
let diagnoseWorker: Worker<DiagnoseJobData> | null = null;

export function getDiagnoseQueue(): Queue<DiagnoseJobData> {
  if (!diagnoseQueue) {
    diagnoseQueue = new Queue<DiagnoseJobData>('diagnose', {
      connection: getBullMqConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { age: 24 * 3600, count: 1000 },
        removeOnFail: { age: 7 * 24 * 3600 },
      },
    });
  }
  return diagnoseQueue;
}

/**
 * Inicializa worker que procesa jobs de diagnose. Llamar UNA vez al startup.
 * Import dinámico de expertService para evitar circular dependency.
 */
export function startDiagnoseWorker(): Worker<DiagnoseJobData> {
  if (diagnoseWorker) return diagnoseWorker;

  diagnoseWorker = new Worker<DiagnoseJobData>(
    'diagnose',
    async (job: Job<DiagnoseJobData>) => {
      const { instanceId, userId } = job.data;
      logger.info('diagnose-worker: start', { jobId: job.id, instanceId });

      // Import dinámico para evitar ciclo con instance.service que importa este queue
      const { expertService } = await import('../modules/expert/expert.service.js');
      await expertService.computeDiagnosis(instanceId, userId, { cierreAprobacion: true });

      logger.info('diagnose-worker: done', { jobId: job.id, instanceId });
    },
    {
      connection: getBullMqConnection(),
      concurrency: 3,
    },
  );

  diagnoseWorker.on('completed', (job) => {
    logger.info('diagnose-worker: completed', { jobId: job.id, instanceId: job.data.instanceId });
  });

  diagnoseWorker.on('failed', (job, err) => {
    logger.error('diagnose-worker: failed', {
      jobId: job?.id,
      instanceId: job?.data.instanceId,
      attempts: job?.attemptsMade,
      error: err.message,
    });
  });

  logger.info('diagnose-worker: ready');
  return diagnoseWorker;
}

export async function stopBullMqInfrastructure(): Promise<void> {
  if (diagnoseWorker) {
    await diagnoseWorker.close();
    diagnoseWorker = null;
  }
  if (diagnoseQueue) {
    await diagnoseQueue.close();
    diagnoseQueue = null;
  }
  if (bullmqConnection) {
    await bullmqConnection.quit();
    bullmqConnection = null;
  }
}
