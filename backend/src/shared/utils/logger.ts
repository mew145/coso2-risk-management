import { env } from '../../config/env.js';

// Logger estructurado sin deps. En prod emite JSON line-delimited (parseable por
// stack ELK/Loki/Datadog). En dev formato compacto legible.

type Level = 'debug' | 'info' | 'warn' | 'error';

const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const minLevel: number = LEVELS[(env.NODE_ENV === 'production' ? 'info' : 'debug') as Level];

const isProd = env.NODE_ENV === 'production';

function format(level: Level, message: string, context?: Record<string, unknown>): string {
  if (isProd) {
    return JSON.stringify({
      time: new Date().toISOString(),
      level,
      msg: message,
      ...context,
    });
  }
  const colorPrefix: Record<Level, string> = {
    debug: '\x1b[90m[DEBUG]\x1b[0m',
    info:  '\x1b[36m[INFO ]\x1b[0m',
    warn:  '\x1b[33m[WARN ]\x1b[0m',
    error: '\x1b[31m[ERROR]\x1b[0m',
  };
  const ctx = context && Object.keys(context).length > 0 ? ' ' + JSON.stringify(context) : '';
  return `${new Date().toISOString()} ${colorPrefix[level]} ${message}${ctx}`;
}

function emit(level: Level, message: string, context?: Record<string, unknown>): void {
  if (LEVELS[level] < minLevel) return;
  const line = format(level, message, context);
  if (level === 'error') {
    process.stderr.write(line + '\n');
  } else {
    process.stdout.write(line + '\n');
  }
}

interface LoggerCtx {
  child: (context: Record<string, unknown>) => LoggerCtx;
  debug: (message: string, context?: Record<string, unknown>) => void;
  info: (message: string, context?: Record<string, unknown>) => void;
  warn: (message: string, context?: Record<string, unknown>) => void;
  error: (message: string, context?: Record<string, unknown>) => void;
}

function createLogger(baseContext: Record<string, unknown> = {}): LoggerCtx {
  const merge = (extra?: Record<string, unknown>) =>
    extra ? { ...baseContext, ...extra } : Object.keys(baseContext).length > 0 ? baseContext : undefined;

  return {
    child: (context) => createLogger({ ...baseContext, ...context }),
    debug: (msg, ctx) => emit('debug', msg, merge(ctx)),
    info:  (msg, ctx) => emit('info',  msg, merge(ctx)),
    warn:  (msg, ctx) => emit('warn',  msg, merge(ctx)),
    error: (msg, ctx) => emit('error', msg, merge(ctx)),
  };
}

export const logger = createLogger();
