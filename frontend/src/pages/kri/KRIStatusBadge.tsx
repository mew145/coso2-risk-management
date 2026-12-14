import type { KRIStatus } from '../../types/index.js';

const STATUS_LABELS: Record<KRIStatus, string> = {
  GREEN: 'Normal',
  YELLOW: 'Alerta',
  RED: 'Crítico',
};

const STATUS_COLORS: Record<KRIStatus, string> = {
  GREEN: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
  YELLOW: 'bg-amber-400/20 text-amber-700 dark:text-amber-300',
  RED: 'bg-red-500/20 text-red-700 dark:text-red-300',
};

const DOT_COLORS: Record<KRIStatus, string> = {
  GREEN: 'bg-emerald-500',
  YELLOW: 'bg-amber-400',
  RED: 'bg-red-500',
};

export function KRIStatusBadge({
  status,
  showLabel = true,
}: {
  status: KRIStatus;
  showLabel?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLORS[status]}`}
    >
      <span className={`inline-block size-2 rounded-full ${DOT_COLORS[status]}`} />
      {showLabel && STATUS_LABELS[status]}
    </span>
  );
}

export function getKRIStatusColor(status: KRIStatus): string {
  return DOT_COLORS[status];
}

export function getKRIStatusLabel(status: KRIStatus): string {
  return STATUS_LABELS[status];
}
