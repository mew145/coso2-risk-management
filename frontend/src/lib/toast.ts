// Toast store ligero (event-based, sin context). Usable desde cualquier lugar.

export type ToastKind = 'success' | 'error' | 'info' | 'warning';

export interface ToastMessage {
  id: number;
  kind: ToastKind;
  message: string;
  durationMs: number;
}

type Listener = (toasts: ToastMessage[]) => void;

const listeners = new Set<Listener>();
let toasts: ToastMessage[] = [];
let nextId = 1;

function emit(): void {
  for (const l of listeners) l(toasts);
}

function push(kind: ToastKind, message: string, durationMs = 4000): void {
  const id = nextId++;
  toasts = [...toasts, { id, kind, message, durationMs }];
  emit();
  setTimeout(() => dismiss(id), durationMs);
}

export function dismiss(id: number): void {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener(toasts);
  return () => listeners.delete(listener);
}

export const toast = {
  success: (message: string, durationMs?: number) => push('success', message, durationMs),
  error:   (message: string, durationMs?: number) => push('error', message, durationMs ?? 5500),
  info:    (message: string, durationMs?: number) => push('info', message, durationMs),
  warning: (message: string, durationMs?: number) => push('warning', message, durationMs),
};

/** Helper para mostrar error de axios con mensaje del backend si está disponible */
export function toastError(err: unknown, fallback = 'Ocurrió un error'): void {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = err as { response?: { data?: { message?: string } } };
    if (resp.response?.data?.message) {
      toast.error(resp.response.data.message);
      return;
    }
  }
  toast.error(fallback);
}
