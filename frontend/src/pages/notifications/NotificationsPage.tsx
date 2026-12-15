import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { PageHead } from '@components/ui/PageHead';
import { api } from '@lib/api';
import { toast, toastError } from '@lib/toast';
import { useNotificationStore } from '@stores/notificationStore';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Info,
  Loader2,
  Trash2,
} from 'lucide-react';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ApiResponse, Notification } from '../../types/index.js';

const TYPE_CONFIG: Record<
  string,
  { label: string; icon: React.ElementType; color: string; bg: string }
> = {
  WORKFLOW_TRANSITION: {
    label: 'Cuestionario',
    icon: Info,
    color: 'var(--ds-primary)',
    bg: 'rgb(27 58 92 / 0.1)',
  },
  KRI_ALERT: {
    label: 'Alerta KRI',
    icon: AlertTriangle,
    color: 'var(--color-status-red)',
    bg: 'rgb(239 68 68 / 0.12)',
  },
};

const FALLBACK_TYPE = {
  label: 'Notificación',
  icon: Bell,
  color: 'var(--ds-fg-muted)',
  bg: 'var(--ds-bg-sunken)',
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('es-BO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Ahora mismo';
  if (mins < 60) return `Hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `Hace ${days} día${days !== 1 ? 's' : ''}`;
  return formatDate(iso);
}

type FilterValue = 'all' | 'unread' | 'KRI_ALERT' | 'WORKFLOW_TRANSITION';

const FILTER_CHIPS: { label: string; value: FilterValue }[] = [
  { label: 'Todas', value: 'all' },
  { label: 'Sin leer', value: 'unread' },
  { label: 'Alertas KRI', value: 'KRI_ALERT' },
  { label: 'Cuestionarios', value: 'WORKFLOW_TRANSITION' },
];

export default function NotificationsPage() {
  const navigate = useNavigate();
  const { notifications, markAsRead, markAllAsRead, setNotifications } = useNotificationStore();
  const [deleting, setDeleting] = useState<Notification | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [filter, setFilter] = useState<FilterValue>('all');

  const handleMarkRead = useCallback(
    async (notif: Notification) => {
      if (notif.isRead) return;
      setMarkingId(notif.id);
      try {
        await api.patch<ApiResponse<Notification>>(`/notifications/${notif.id}/read`);
        markAsRead(notif.id);
      } catch {
        /* ignore */
      } finally {
        setMarkingId(null);
      }
    },
    [markAsRead],
  );

  const handleMarkAllRead = useCallback(async () => {
    setMarkingAll(true);
    try {
      await api.patch('/notifications/read-all');
      markAllAsRead();
    } catch {
      /* ignore */
    } finally {
      setMarkingAll(false);
    }
  }, [markAllAsRead]);

  // DELETE /notifications/:id — con confirmación; se quita del store local
  // (setNotifications recalcula el contador de no leídas).
  const handleDelete = useCallback(async () => {
    if (!deleting) return;
    try {
      await api.delete(`/notifications/${deleting.id}`);
      setNotifications(
        useNotificationStore.getState().notifications.filter((n) => n.id !== deleting.id),
      );
      toast.success('Notificación eliminada');
    } catch (err) {
      toastError(err, 'No se pudo eliminar la notificación');
    } finally {
      setDeleting(null);
    }
  }, [deleting, setNotifications]);

  const handleClick = useCallback(
    async (notif: Notification) => {
      await handleMarkRead(notif);
      const meta = notif.metadata as Record<string, string> | null;
      if (notif.type === 'WORKFLOW_TRANSITION' && meta?.instanceId) {
        navigate(`/questionnaires/instances/${meta.instanceId}`);
      } else if (notif.type === 'KRI_ALERT' && meta?.kriId) {
        navigate(`/kri/${meta.kriId}`);
      }
    },
    [handleMarkRead, navigate],
  );

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const displayed = notifications.filter((n) => {
    if (filter === 'unread') return !n.isRead;
    if (filter === 'all') return true;
    return n.type === filter;
  });

  return (
    <div className="space-y-6">
      <PageHead
        title="Notificaciones"
        sub={unreadCount > 0 ? `${unreadCount} sin leer` : 'Todo al día'}
        actions={
          <Button
            variant="outline"
            size="sm"
            disabled={markingAll || unreadCount === 0}
            onClick={handleMarkAllRead}
          >
            {markingAll ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CheckCheck className="size-3.5" />
            )}
            Marcar todas leídas
          </Button>
        }
      />

      {/* Filter chips */}
      <div className="flex flex-wrap gap-2">
        {FILTER_CHIPS.map((chip) => (
          <button
            type="button"
            key={chip.value}
            aria-pressed={filter === chip.value}
            onClick={() => setFilter(chip.value)}
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors"
            style={
              filter === chip.value
                ? {
                    background: 'var(--ds-primary)',
                    borderColor: 'var(--ds-primary)',
                    color: 'white',
                  }
                : {
                    background: 'var(--ds-bg-sunken)',
                    borderColor: 'var(--ds-border)',
                    color: 'var(--ds-fg-muted)',
                  }
            }
          >
            {chip.label}
            {chip.value === 'unread' && unreadCount > 0 && (
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  background: filter === 'unread' ? 'rgba(255,255,255,0.25)' : 'var(--ds-accent)',
                  color: filter === 'unread' ? 'white' : '#0F2440',
                }}
              >
                {unreadCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* List */}
      <div
        className="rounded-[var(--ds-radius-card,14px)] border bg-card overflow-hidden"
        style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
      >
        {displayed.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-14 text-[var(--ds-fg-muted)]">
            <BellOff className="size-9 opacity-30" />
            <p className="text-[13px]">
              {filter === 'unread' ? 'No hay notificaciones sin leer' : 'No hay notificaciones'}
            </p>
          </div>
        ) : (
          <ul>
            {displayed.map((notif, idx) => {
              const cfg = TYPE_CONFIG[notif.type] ?? FALLBACK_TYPE;
              const TypeIcon = cfg.icon;
              return (
                <li
                  key={notif.id}
                  className="relative flex items-start gap-3.5 px-5 py-4 transition-colors"
                  style={{
                    borderBottom:
                      idx < displayed.length - 1 ? '1px solid var(--ds-border)' : undefined,
                    background: !notif.isRead ? 'rgb(27 58 92 / 0.04)' : undefined,
                  }}
                >
                  {/* Unread dot */}
                  <div className="mt-1 shrink-0 w-2">
                    {!notif.isRead && (
                      <span
                        className="block size-2 rounded-full"
                        style={{ background: 'var(--ds-accent)' }}
                      />
                    )}
                  </div>

                  {/* Type icon */}
                  <div
                    className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg"
                    style={{ background: cfg.bg }}
                  >
                    <TypeIcon className="size-4" style={{ color: cfg.color }} />
                  </div>

                  {/* Content */}
                  <button
                    type="button"
                    className="flex-1 text-left"
                    onClick={() => handleClick(notif)}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-[var(--ds-fg)]">
                        {notif.title}
                      </span>
                      <span
                        className="inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                        style={{ background: cfg.bg, color: cfg.color }}
                      >
                        {cfg.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12.5px] text-[var(--ds-fg-muted)]">
                      {notif.message}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--ds-fg-subtle)]">
                      {relativeTime(notif.createdAt)}
                    </p>
                  </button>

                  {/* Mark read */}
                  {!notif.isRead && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleMarkRead(notif);
                      }}
                      disabled={markingId === notif.id}
                      title="Marcar como leída"
                      aria-label={`Marcar como leída: ${notif.title}`}
                      className="mt-1 shrink-0 text-[var(--ds-fg-muted)] hover:text-[var(--ds-primary)] disabled:opacity-40"
                    >
                      {markingId === notif.id ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Check className="size-3.5" />
                      )}
                    </button>
                  )}

                  {/* Eliminar */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleting(notif);
                    }}
                    title="Eliminar notificación"
                    aria-label={`Eliminar notificación: ${notif.title}`}
                    className="mt-1 shrink-0 text-[var(--ds-fg-muted)] hover:text-[var(--color-status-red)]"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        title="Eliminar notificación"
        message={`¿Eliminar la notificación "${deleting?.title ?? ''}"? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
