import { Button } from '@components/ui/button';
import { triggerDownload } from '@lib/download';
import { FileDown, History, Loader2, RefreshCw, X } from 'lucide-react';

export interface PreviewState {
  /** Clave del reporte en el catálogo (o `diag-<instanceId>`). */
  key: string;
  title: string;
  filename: string;
  blobUrl: string | null;
  blob: Blob | null;
  loading: boolean;
  error: string | null;
  generatedAt: Date | null;
  /** true si lo mostrado viene del historial (no regenerado). */
  fromHistory?: boolean;
}

interface HistoryHint {
  createdAt: string;
  onViewLast: () => void;
}

interface Props {
  state: PreviewState;
  /** Última emisión archivada del mismo tipo, si existe. */
  historyHint?: HistoryHint | null;
  onRegenerate: () => void;
  onClose: () => void;
}

function timeAgo(d: Date | string): string {
  const ms = Date.now() - new Date(d).getTime();
  const min = Math.round(ms / 60000);
  if (min < 1) return 'hace instantes';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(d).toLocaleDateString('es-BO');
}

/** Visor de PDF embebido (blob) con toolbar de exportación. */
export function ReportPreview({ state, historyHint, onRegenerate, onClose }: Props) {
  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-[var(--ds-radius-card,14px)] border bg-card"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      {/* Toolbar */}
      <div
        className="flex items-center gap-2 border-b px-4 py-2.5"
        style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
      >
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-[var(--ds-fg)]">
            {state.title}
          </div>
          <div className="text-[11px] text-[var(--ds-fg-muted)]">
            {state.loading
              ? 'Generando documento…'
              : state.fromHistory && state.generatedAt
                ? `Versión archivada · emitida ${timeAgo(state.generatedAt)}`
                : state.generatedAt
                  ? `Generado ${timeAgo(state.generatedAt)} · vista previa = documento exportado`
                  : ''}
          </div>
        </div>
        {historyHint && !state.fromHistory && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-[12px]"
            onClick={historyHint.onViewLast}
            disabled={state.loading}
          >
            <History className="size-3.5" />
            Ver última ({timeAgo(historyHint.createdAt)})
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 text-[12px]"
          onClick={onRegenerate}
          disabled={state.loading}
        >
          <RefreshCw className={`size-3.5 ${state.loading ? 'animate-spin' : ''}`} />
          {state.fromHistory ? 'Generar nueva' : 'Regenerar'}
        </Button>
        <Button
          size="sm"
          className="h-8 gap-1.5 text-[12px] hover:opacity-90"
          style={{ background: 'var(--ds-primary)', color: 'white' }}
          disabled={!state.blob || state.loading}
          onClick={() => state.blob && triggerDownload(state.blob, state.filename)}
        >
          <FileDown className="size-3.5" />
          Exportar PDF
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-8 w-8 p-0"
          onClick={onClose}
          title="Cerrar vista previa"
        >
          <X className="size-4" />
        </Button>
      </div>

      {/* Cuerpo */}
      <div className="min-h-0 flex-1" style={{ background: '#525659' }}>
        {state.loading ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-white/80">
            <Loader2 className="size-7 animate-spin" />
            <p className="text-[13px]">Generando el documento con datos actuales…</p>
          </div>
        ) : state.error ? (
          <div className="flex h-full items-center justify-center px-8">
            <div className="max-w-md rounded-xl bg-white p-5 text-center">
              <p className="text-[13px] font-semibold text-[var(--color-status-red)]">
                No se pudo generar el reporte
              </p>
              <p className="mt-1 text-[12px] text-[var(--ds-fg-muted)]">{state.error}</p>
              <Button size="sm" variant="outline" className="mt-3" onClick={onRegenerate}>
                Reintentar
              </Button>
            </div>
          </div>
        ) : state.blobUrl ? (
          <iframe title={state.title} src={state.blobUrl} className="h-full w-full border-0" />
        ) : null}
      </div>
    </div>
  );
}
