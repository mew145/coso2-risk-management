import * as Sentry from '@sentry/node';
import { env } from './env.js';

let initialized = false;

/**
 * Init Sentry. Llamar antes que cualquier otro require/import del app.
 * Si no hay DSN, no-op (dev local sin Sentry).
 */
export function initSentry(): void {
  if (initialized) return;
  if (!env.SENTRY_DSN) return;

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    release: env.RELEASE,
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
    // PII scrubbing: filtrar passwords, tokens, emails sensibles en context
    beforeSend(event) {
      // Filtrar headers sensibles
      if (event.request?.headers) {
        const headers = event.request.headers as Record<string, string>;
        for (const k of Object.keys(headers)) {
          const lower = k.toLowerCase();
          if (lower === 'authorization' || lower === 'cookie' || lower === 'x-api-key' || lower.includes('token')) {
            headers[k] = '[REDACTED]';
          }
        }
      }
      // Filtrar body fields sensibles
      if (event.request?.data && typeof event.request.data === 'object') {
        const data = event.request.data as Record<string, unknown>;
        for (const k of Object.keys(data)) {
          const lower = k.toLowerCase();
          if (
            lower.includes('password') ||
            lower.includes('token') ||
            lower.includes('secret') ||
            lower === 'currentpassword' ||
            lower === 'newpassword' ||
            lower === 'totpcode'
          ) {
            data[k] = '[REDACTED]';
          }
        }
      }
      return event;
    },
    // Ignorar errores comunes ruidosos
    ignoreErrors: [
      'ECONNRESET',
      'ECONNABORTED',
      // Errores de validación esperados (4xx) no son bugs
      'BAD_REQUEST',
      'UNAUTHORIZED',
      'FORBIDDEN',
      'NOT_FOUND',
      'CONFLICT',
    ],
  });

  initialized = true;
}

export const isSentryEnabled = (): boolean => initialized;

export { Sentry };
