import { describe, it, expect, beforeEach } from 'vitest';
import { toast, subscribeToasts } from '@lib/toast';

describe('toast store', () => {
  let captured: Array<{ id: number; message: string }> = [];
  let unsubscribe: (() => void) | undefined;

  beforeEach(() => {
    captured = [];
    unsubscribe?.();
    unsubscribe = subscribeToasts((toasts) => {
      captured = toasts.map((t) => ({ id: t.id, message: t.message }));
    });
  });

  it('toast.success agrega un mensaje', () => {
    toast.success('Hello world', 100);
    expect(captured.length).toBeGreaterThan(0);
    expect(captured.at(-1)?.message).toBe('Hello world');
  });

  it('toast.error con kind diferente', () => {
    toast.error('Boom', 100);
    expect(captured.at(-1)?.message).toBe('Boom');
  });

  it('subscriber recibe estado inicial', () => {
    expect(Array.isArray(captured)).toBe(true);
  });

  it('toasts diferentes tienen IDs únicos', () => {
    const before = captured.length;
    toast.success('First', 100);
    toast.success('Second', 100);
    const ids = captured.slice(before).map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
