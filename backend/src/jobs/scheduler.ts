import { logger } from '../shared/utils/logger.js';

// Scheduler simple basado en setInterval. Sin dependencias externas.
// Cada job declara hora del día (UTC) y handler. Tick horario verifica si
// corresponde ejecutar. Idempotencia: lastRunDate por job impide doble ejecución
// en el mismo día.

export interface ScheduledJob {
  id: string;
  /** Hora UTC (0-23) en que debe ejecutarse el job */
  hourUtc: number;
  handler: () => Promise<void>;
}

interface JobState {
  job: ScheduledJob;
  lastRunDate: string | null; // YYYY-MM-DD
}

const states = new Map<string, JobState>();
let intervalHandle: NodeJS.Timeout | null = null;

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

async function runJob(state: JobState, reason: string): Promise<void> {
  const startedAt = Date.now();
  logger.info('scheduler: job start', { jobId: state.job.id, reason });
  try {
    await state.job.handler();
    state.lastRunDate = todayUtc();
    logger.info('scheduler: job done', { jobId: state.job.id, durationMs: Date.now() - startedAt });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('scheduler: job failed', { jobId: state.job.id, error: msg });
  }
}

async function tick(): Promise<void> {
  const hour = new Date().getUTCHours();
  const today = todayUtc();
  for (const state of states.values()) {
    if (state.job.hourUtc !== hour) continue;
    if (state.lastRunDate === today) continue;
    await runJob(state, `scheduled hour=${hour}`);
  }
}

export function registerJob(job: ScheduledJob): void {
  if (states.has(job.id)) {
    logger.warn('scheduler: job re-registered', { jobId: job.id });
  }
  states.set(job.id, { job, lastRunDate: null });
}

export function startScheduler(): void {
  if (intervalHandle) return;
  // Primer tick inmediato (idempotente, solo corre jobs cuya hora coincide)
  void tick();
  // Luego cada hora exacta
  intervalHandle = setInterval(() => { void tick(); }, 60 * 60 * 1000);
  logger.info('scheduler: started', { jobCount: states.size });
}

export function stopScheduler(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}

// Para tests o ejecución manual
export async function triggerJob(jobId: string): Promise<void> {
  const state = states.get(jobId);
  if (!state) throw new Error(`Job ${jobId} no registrado`);
  await runJob(state, 'manual trigger');
}
