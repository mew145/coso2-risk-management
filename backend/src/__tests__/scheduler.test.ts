import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { registerJob, triggerJob, stopScheduler } from '../jobs/scheduler.js';

describe('scheduler', () => {
  beforeEach(() => {
    stopScheduler();
  });

  afterEach(() => {
    stopScheduler();
  });

  it('triggerJob ejecuta el handler registrado', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    registerJob({ id: 'test-trigger-1', hourUtc: 0, handler });

    await triggerJob('test-trigger-1');

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('triggerJob captura errores del handler sin tirar', async () => {
    const handler = vi.fn().mockRejectedValue(new Error('boom'));
    registerJob({ id: 'test-trigger-2', hourUtc: 0, handler });

    // No debe propagar el error — scheduler logea y continúa
    await expect(triggerJob('test-trigger-2')).resolves.not.toThrow();
    expect(handler).toHaveBeenCalled();
  });

  it('triggerJob falla si el job no está registrado', async () => {
    await expect(triggerJob('nonexistent')).rejects.toThrow('no registrado');
  });

  it('registerJob permite re-registrar (reemplaza handler previo)', async () => {
    const handler1 = vi.fn().mockResolvedValue(undefined);
    const handler2 = vi.fn().mockResolvedValue(undefined);

    registerJob({ id: 'test-replace', hourUtc: 0, handler: handler1 });
    registerJob({ id: 'test-replace', hourUtc: 0, handler: handler2 });

    await triggerJob('test-replace');

    expect(handler1).not.toHaveBeenCalled();
    expect(handler2).toHaveBeenCalledTimes(1);
  });
});
