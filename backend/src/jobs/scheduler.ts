import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { getRedisClient } from '../config/redis.js';
import { logger } from '../shared/utils/logger.js';

// Scheduler diario basado en setInterval (sin cron externo).
// Cada job declara hora UTC y handler. Un tick cada TICK_MS revisa qué jobs tocan.
//
// Coordinación multi-réplica / reinicios (Redis):
//  - `scheduler:lastRun:<jobId>` = YYYY-MM-DD de la última ejecución OK (persistente): un reinicio
//    no vuelve a correr un job que ya corrió hoy, y permite recuperar uno saltado (catch-up).
//  - `scheduler:lock:<jobId>` = SET NX PX (token por proceso): solo UNA réplica ejecuta el job.
//    Si el job falla el lock NO se libera: expira solo (LOCK_TTL_MS) y actúa como backoff.
//  - Catch-up: si el proceso estuvo caído a la hora programada, el job corre en el siguiente tick
//    dentro de CATCHUP_WINDOW_HOURS, siempre que haya un lastRun previo en Redis (evita que un
//    deploy nuevo dispare todos los jobs a la vez).
// Fallback sin Redis (o NODE_ENV=test): estado en memoria, solo a la hora exacta (comportamiento
// histórico) y con warning en log.

export interface ScheduledJob {
  id: string;
  /** Hora UTC (0-23) en que debe ejecutarse el job */
  hourUtc: number;
  handler: () => Promise<void>;
}

interface JobState {
  job: ScheduledJob;
  lastRunDate: string | null; // YYYY-MM-DD (fallback en memoria)
  lastAttemptDate: string | null; // fallback: un solo intento por día (sin tormenta de reintentos)
}

const TICK_MS = 5 * 60 * 1000;
const LOCK_TTL_MS = 60 * 60 * 1000;
const CATCHUP_WINDOW_HOURS = 6;
const REDIS_TIMEOUT_MS = 3000;
const LAST_RUN_TTL_S = 40 * 24 * 60 * 60;

const INSTANCE_TOKEN = `${process.pid}-${randomUUID()}`;
const states = new Map<string, JobState>();
let intervalHandle: NodeJS.Timeout | null = null;
let redisWarned = false;

const lastRunKey = (jobId: string) => `scheduler:lastRun:${jobId}`;
const lockKey = (jobId: string) => `scheduler:lock:${jobId}`;

// Borra el lock solo si sigue siendo nuestro (no pisar el de otra réplica tras expirar).
const RELEASE_LUA =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function redisEnabled(): boolean {
  return env.NODE_ENV !== 'test';
}

/** Ejecuta un comando Redis con timeout. `undefined` = Redis no disponible (→ fallback). */
async function withRedis<T>(fn: (r: ReturnType<typeof getRedisClient>) => Promise<T>): Promise<T | undefined> {
  if (!redisEnabled()) return undefined;
  let timer: NodeJS.Timeout | undefined;
  try {
    const result = await Promise.race([
      fn(getRedisClient()),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), REDIS_TIMEOUT_MS);
      }),
    ]);
    redisWarned = false;
    return result;
  } catch (err) {
    if (!redisWarned) {
      logger.warn('scheduler: Redis no disponible, se ejecuta in-process (sin lock entre réplicas)', {
        error: err instanceof Error ? err.message : String(err),
      });
      redisWarned = true;
    }
    return undefined;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function executeHandler(state: JobState, reason: string): Promise<boolean> {
  const startedAt = Date.now();
  logger.info('scheduler: job start', { jobId: state.job.id, reason });
  try {
    await state.job.handler();
    state.lastRunDate = todayUtc();
    logger.info('scheduler: job done', { jobId: state.job.id, durationMs: Date.now() - startedAt });
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('scheduler: job failed', { jobId: state.job.id, error: msg });
    return false;
  }
}

/** Ejecución coordinada: lock distribuido + lastRun persistente. */
async function runCoordinated(state: JobState, reason: string): Promise<void> {
  const { id } = state.job;
  const today = todayUtc();

  const acquired = await withRedis((r) => r.set(lockKey(id), INSTANCE_TOKEN, 'PX', LOCK_TTL_MS, 'NX'));
  if (acquired === undefined) {
    // Sin Redis: fallback en memoria (un intento por día, como el scheduler histórico)
    if (state.lastRunDate === today || state.lastAttemptDate === today) return;
    state.lastAttemptDate = today;
    await executeHandler(state, `${reason} (in-process)`);
    return;
  }
  if (acquired !== 'OK') {
    logger.info('scheduler: job omitido, lock tomado por otra réplica', { jobId: id });
    return;
  }

  // Re-chequeo tras tomar el lock: otra réplica pudo terminarlo entre el tick y el lock.
  const last = await withRedis((r) => r.get(lastRunKey(id)));
  if (last === today) {
    await withRedis((r) => r.eval(RELEASE_LUA, 1, lockKey(id), INSTANCE_TOKEN));
    return;
  }

  const ok = await executeHandler(state, reason);
  if (ok) {
    await withRedis((r) => r.set(lastRunKey(id), today, 'EX', LAST_RUN_TTL_S));
    await withRedis((r) => r.eval(RELEASE_LUA, 1, lockKey(id), INSTANCE_TOKEN));
  }
  // Si falló: el lock queda hasta expirar (backoff de LOCK_TTL_MS antes de reintentar).
}

function hoursSinceScheduled(hourUtc: number, now: Date): number {
  return now.getUTCHours() - hourUtc;
}

async function tick(): Promise<void> {
  const now = new Date();
  const today = todayUtc();
  for (const state of states.values()) {
    const delta = hoursSinceScheduled(state.job.hourUtc, now);
    if (delta < 0) continue; // aún no llega la hora de hoy

    if (delta === 0) {
      // Hora exacta: comportamiento histórico (con o sin Redis)
      if (state.lastRunDate === today) continue;
      const last = await withRedis((r) => r.get(lastRunKey(state.job.id)));
      if (last === today) {
        state.lastRunDate = today;
        continue;
      }
      await runCoordinated(state, `scheduled hour=${state.job.hourUtc}`);
      continue;
    }

    // Catch-up (solo con estado persistente en Redis)
    if (delta > CATCHUP_WINDOW_HOURS || state.lastRunDate === today) continue;
    const last = await withRedis((r) => r.get(lastRunKey(state.job.id)));
    if (last === undefined || last === null) continue; // sin Redis o sin historial → no catch-up
    if (last === today) {
      state.lastRunDate = today;
      continue;
    }
    await runCoordinated(state, `catch-up (programado ${state.job.hourUtc}:00 UTC, último ${last})`);
  }
}

export function registerJob(job: ScheduledJob): void {
  if (states.has(job.id)) {
    logger.warn('scheduler: job re-registered', { jobId: job.id });
  }
  states.set(job.id, { job, lastRunDate: null, lastAttemptDate: null });
}

export function startScheduler(): void {
  if (intervalHandle) return;
  // Primer tick inmediato (idempotente: lastRun + lock evitan dobles ejecuciones)
  void tick();
  intervalHandle = setInterval(() => { void tick(); }, TICK_MS);
  logger.info('scheduler: started', { jobCount: states.size, tickMs: TICK_MS });
}

export function stopScheduler(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}

// Para tests o ejecución manual: corre siempre (sin lock) y registra lastRun si termina OK.
export async function triggerJob(jobId: string): Promise<void> {
  const state = states.get(jobId);
  if (!state) throw new Error(`Job ${jobId} no registrado`);
  const ok = await executeHandler(state, 'manual trigger');
  if (ok) {
    await withRedis((r) => r.set(lastRunKey(jobId), todayUtc(), 'EX', LAST_RUN_TTL_S));
  }
}
