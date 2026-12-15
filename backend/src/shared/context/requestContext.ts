import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Contexto por petición (request-scoped) vía AsyncLocalStorage — cero deps.
 * Lo puebla `requestContextMiddleware`; `authenticate` añade userId/sessionId/role.
 * `writeAuditLog` lo lee para enriquecer cada registro sin recibir `req`.
 */
export interface RequestContext {
  requestId: string;
  ip?: string;
  userAgent?: string;
  userId?: string;
  sessionId?: string;
  role?: string;
}

const als = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(ctx: RequestContext, fn: () => T): T {
  return als.run(ctx, fn);
}

export function getRequestContext(): RequestContext | undefined {
  return als.getStore();
}

/** Rellena los campos del actor una vez autenticado (mismo store de la petición). */
export function setUserContext(partial: { userId?: string; sessionId?: string; role?: string }): void {
  const store = als.getStore();
  if (store) Object.assign(store, partial);
}
