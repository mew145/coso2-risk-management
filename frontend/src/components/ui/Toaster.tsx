import { dismiss, subscribeToasts, type ToastKind, type ToastMessage } from '@lib/toast';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const STYLES: Record<
  ToastKind,
  { bg: string; border: string; color: string; Icon: typeof CheckCircle2 }
> = {
  success: {
    bg: 'rgb(16 185 129 / 0.08)',
    border: 'rgb(16 185 129 / 0.4)',
    color: 'var(--color-status-green)',
    Icon: CheckCircle2,
  },
  error: {
    bg: 'rgb(239 68 68 / 0.08)',
    border: 'rgb(239 68 68 / 0.4)',
    color: 'var(--color-status-red)',
    Icon: AlertCircle,
  },
  warning: {
    bg: 'rgb(245 158 11 / 0.08)',
    border: 'rgb(245 158 11 / 0.4)',
    color: 'var(--color-status-yellow)',
    Icon: AlertTriangle,
  },
  info: {
    bg: 'rgb(59 130 246 / 0.08)',
    border: 'rgb(59 130 246 / 0.4)',
    color: 'var(--color-status-blue)',
    Icon: Info,
  },
};

export function Toaster() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => subscribeToasts(setToasts), []);

  if (toasts.length === 0) return null;

  return createPortal(
    <section
      className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
      aria-label="Notificaciones"
    >
      {toasts.map((t) => {
        const { bg, border, color, Icon } = STYLES[t.kind];
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-lg border px-4 py-3 shadow-lg min-w-[280px] max-w-[420px] animate-in fade-in slide-in-from-bottom-2"
            style={{
              background: 'var(--ds-bg-elev)',
              borderColor: border,
              boxShadow: 'var(--ds-shadow-lg)',
            }}
            role={t.kind === 'error' ? 'alert' : 'status'}
          >
            <div
              className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full"
              style={{ background: bg }}
            >
              <Icon className="size-3.5" style={{ color }} />
            </div>
            <p className="flex-1 text-[13px] leading-snug text-[var(--ds-fg)]">{t.message}</p>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Cerrar"
              className="shrink-0 rounded p-0.5 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]"
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </section>,
    document.body,
  );
}
