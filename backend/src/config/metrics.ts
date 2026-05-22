import client from 'prom-client';
import type { NextFunction, Request, Response } from 'express';

const register = new client.Registry();
register.setDefaultLabels({ service: 'coso2-backend' });

// Default Node.js metrics: heap, GC, event loop lag, etc.
client.collectDefaultMetrics({ register });

// ── Custom metrics ─────────────────────────────────────────────────────────

export const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [register],
});

export const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

export const activeSessions = new client.Gauge({
  name: 'active_sessions_total',
  help: 'Currently active user sessions',
  registers: [register],
});

export const jobsExecuted = new client.Counter({
  name: 'jobs_executed_total',
  help: 'Total scheduled jobs executed',
  labelNames: ['job_id', 'result'],
  registers: [register],
});

export const dbQueryDuration = new client.Histogram({
  name: 'db_query_duration_seconds',
  help: 'Prisma query duration',
  labelNames: ['model', 'action'],
  buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5],
  registers: [register],
});

export const cacheHits = new client.Counter({
  name: 'cache_hits_total',
  help: 'Redis cache hits',
  labelNames: ['key_prefix'],
  registers: [register],
});

export const cacheMisses = new client.Counter({
  name: 'cache_misses_total',
  help: 'Redis cache misses',
  labelNames: ['key_prefix'],
  registers: [register],
});

// ── Middleware: instrument every HTTP request ───────────────────────────────

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationSec = Number(process.hrtime.bigint() - start) / 1e9;
    // Usar route pattern (no path con :id concretos) para evitar cardinality explosion
    const route = (req.route?.path as string | undefined) ?? req.path.replace(/\/[0-9a-f-]{8,}/g, '/:id');
    const labels = {
      method: req.method,
      route,
      status_code: String(res.statusCode),
    };
    httpRequestDuration.observe(labels, durationSec);
    httpRequestsTotal.inc(labels);
  });
  next();
}

// ── Endpoint handler ────────────────────────────────────────────────────────

export async function metricsHandler(req: Request, res: Response): Promise<void> {
  // Auth opcional: si METRICS_TOKEN está seteado en env, requerirlo
  const { env } = await import('./env.js');
  if (env.METRICS_TOKEN) {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${env.METRICS_TOKEN}`) {
      res.status(401).send('Unauthorized');
      return;
    }
  }
  res.setHeader('Content-Type', register.contentType);
  res.send(await register.metrics());
}

export { register };
