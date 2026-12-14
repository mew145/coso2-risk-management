import { FileDown, FolderOpen, LayoutGrid, Loader2, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import GridLayout, { type Layout, type LayoutItem, useContainerWidth } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import { WidgetPalette } from '@components/reports/WidgetPalette';
import { type WidgetCtx, WidgetRenderer } from '@components/reports/WidgetRenderer';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { Input } from '@components/ui/input';
import { PageHead } from '@components/ui/PageHead';
import { useCursorList } from '@hooks/useCursorList';
import { api } from '@lib/api';
import { blobErrorMessage, downloadFilePost } from '@lib/download';
import { toast, toastError } from '@lib/toast';
import type {
  ApiResponse,
  AuditProject,
  Client,
  MetricCatalogItem,
  ReportScope,
  ReportTemplate,
  ReportWidget,
  WidgetType,
} from '../../types/index.js';

const NAVY = '#1B3A5C';
const selectCls = 'h-9 rounded-md border bg-card px-2 text-[13px]';

function kindToType(kind: string): WidgetType {
  if (['kpi', 'bar', 'line', 'pie', 'donut', 'radar', 'heatmap', 'table'].includes(kind))
    return kind as WidgetType;
  return 'bar';
}

function MoreButton({
  shown,
  loading,
  onClick,
  label,
}: {
  shown: boolean;
  loading: boolean;
  onClick: () => void;
  label: string;
}) {
  if (!shown) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="h-9 rounded-md border px-2 text-[11.5px] text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] disabled:opacity-50"
      style={{ borderColor: 'var(--ds-border)' }}
    >
      {loading ? 'Cargando…' : label}
    </button>
  );
}

export default function ReportBuilderPage() {
  const [catalog, setCatalog] = useState<MetricCatalogItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  // Selectores paginados por cursor (no se cortan en limit=100).
  const projectsList = useCursorList<AuditProject>('/projects', 50);
  const clientsList = useCursorList<Client>('/clients', 50);
  const templatesList = useCursorList<ReportTemplate>('/report-templates', 25);
  const projects = projectsList.items;
  const clients = clientsList.items;
  const templates = templatesList.items;

  const [templateId, setTemplateId] = useState<string | null>(null);
  const [name, setName] = useState('Nuevo reporte');
  const [scope, setScope] = useState<ReportScope>('PROJECT');
  const [widgets, setWidgets] = useState<ReportWidget[]>([]);
  const [projectId, setProjectId] = useState('');
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [clientId, setClientId] = useState('');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [renderingId, setRenderingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ReportTemplate | null>(null);
  const { width, containerRef } = useContainerWidth();

  useEffect(() => {
    api
      .get<ApiResponse<MetricCatalogItem[]>>('/report-templates/metrics')
      .then((r) => setCatalog(r.data.data ?? []))
      .catch((err) => toastError(err, 'No se pudo cargar el catálogo de indicadores'))
      .finally(() => setLoadingCatalog(false));
  }, []);

  // Proyecto por defecto: el primero cargado.
  useEffect(() => {
    if (!projectId && projects[0]) setProjectId(projects[0].id);
  }, [projects, projectId]);

  const ctx: WidgetCtx = useMemo(
    () => ({
      projectId: scope === 'PROJECT' ? projectId || undefined : undefined,
      projectIds: scope === 'PORTFOLIO' ? projectIds : undefined,
      clientId: clientId || undefined,
    }),
    [scope, projectId, projectIds, clientId],
  );

  const layout: LayoutItem[] = widgets.map((w) => ({
    i: w.id,
    x: w.grid.x,
    y: w.grid.y,
    w: w.grid.w,
    h: w.grid.h,
    minW: 2,
    minH: 2,
  }));

  const addWidget = (m: MetricCatalogItem) => {
    const id = `w_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const maxY = widgets.reduce((acc, w) => Math.max(acc, w.grid.y + w.grid.h), 0);
    const type = kindToType(m.defaultKind);
    setWidgets((ws) => [
      ...ws,
      {
        id,
        type,
        metricKey: m.key,
        title: m.label,
        grid: { x: 0, y: maxY, w: type === 'kpi' ? 3 : 6, h: type === 'kpi' ? 2 : 4 },
      },
    ]);
  };

  const removeWidget = (id: string) => setWidgets((ws) => ws.filter((w) => w.id !== id));

  const onLayoutChange = useCallback((l: Layout) => {
    setWidgets((ws) =>
      ws.map((w) => {
        const li = l.find((x) => x.i === w.id);
        return li ? { ...w, grid: { x: li.x, y: li.y, w: li.w, h: li.h } } : w;
      }),
    );
  }, []);

  const applyTemplate = (t: ReportTemplate) => {
    setTemplateId(t.id);
    setName(t.name);
    setScope(t.scope);
    setWidgets(t.layout ?? []);
  };

  /** Abre una plantilla guardada con su definición vigente (GET /report-templates/:id). */
  const openTemplate = async (id: string) => {
    setOpeningId(id);
    try {
      const { data } = await api.get<ApiResponse<ReportTemplate>>(`/report-templates/${id}`);
      if (data.data) {
        applyTemplate(data.data);
        toast.success(`Plantilla "${data.data.name}" abierta`);
      }
    } catch (err) {
      toastError(err, 'No se pudo abrir la plantilla');
    } finally {
      setOpeningId(null);
    }
  };

  const newTemplate = () => {
    setTemplateId(null);
    setName('Nuevo reporte');
    setScope('PROJECT');
    setWidgets([]);
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = { name, scope, layout: widgets };
      if (templateId) {
        const { data } = await api.patch<ApiResponse<ReportTemplate>>(
          `/report-templates/${templateId}`,
          body,
        );
        if (data.data)
          templatesList.setItems((ts) => ts.map((t) => (t.id === data.data!.id ? data.data! : t)));
        toast.success('Plantilla actualizada');
      } else {
        const { data } = await api.post<ApiResponse<ReportTemplate>>('/report-templates', body);
        if (data.data) {
          setTemplateId(data.data.id);
          templatesList.setItems((t) => [data.data!, ...t]);
        }
        toast.success('Plantilla guardada');
      }
    } catch (err) {
      toastError(err, 'No se pudo guardar la plantilla');
    } finally {
      setSaving(false);
    }
  };

  const ctxReady = scope === 'PROJECT' ? !!projectId : projectIds.length > 0;

  const exportPdf = async () => {
    if (widgets.length === 0) {
      toast.error('Agrega al menos un indicador');
      return;
    }
    setExporting(true);
    try {
      await downloadFilePost(
        '/report-templates/render.pdf',
        { definition: { name, scope, layout: widgets }, ctx },
        `${name}.pdf`,
      );
    } catch (err) {
      toast.error(await blobErrorMessage(err, 'No se pudo exportar el PDF'));
    } finally {
      setExporting(false);
    }
  };

  /** Renderiza una plantilla guardada con el contexto actual (POST /report-templates/:id/render.pdf). */
  const renderSaved = async (t: ReportTemplate) => {
    const renderCtx =
      t.scope === 'PROJECT'
        ? { projectId: projectId || undefined, clientId: clientId || undefined }
        : { projectIds, clientId: clientId || undefined };
    if (t.scope === 'PROJECT' && !projectId) {
      toast.error('Selecciona un proyecto para renderizar la plantilla');
      return;
    }
    if (t.scope === 'PORTFOLIO' && projectIds.length === 0) {
      toast.error('Selecciona al menos un proyecto del portafolio');
      return;
    }
    setRenderingId(t.id);
    try {
      await downloadFilePost(
        `/report-templates/${t.id}/render.pdf`,
        { ctx: renderCtx },
        `${t.name}.pdf`,
      );
    } catch (err) {
      toast.error(await blobErrorMessage(err, 'No se pudo renderizar la plantilla'));
    } finally {
      setRenderingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/report-templates/${deleting.id}`);
      templatesList.setItems((ts) => ts.filter((t) => t.id !== deleting.id));
      if (templateId === deleting.id) newTemplate();
      toast.success('Plantilla eliminada');
    } catch (err) {
      toastError(err, 'No se pudo eliminar la plantilla');
    } finally {
      setDeleting(null);
    }
  };

  if (loadingCatalog || projectsList.loading)
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );

  return (
    <div className="space-y-5">
      <PageHead
        title="Constructor de reportes"
        sub="Arrastra indicadores, acomoda el tablero y exporta a PDF"
      />

      {/* Toolbar */}
      <div
        className="flex flex-wrap items-center gap-2 rounded-xl border p-3"
        style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
      >
        <Input
          aria-label="Nombre del reporte"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-9 max-w-[240px] text-[13px]"
          placeholder="Nombre del reporte"
        />
        <select
          aria-label="Alcance del reporte"
          value={scope}
          onChange={(e) => setScope(e.target.value as ReportScope)}
          className={selectCls}
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <option value="PROJECT">Proyecto</option>
          <option value="PORTFOLIO">Portafolio</option>
        </select>
        {scope === 'PROJECT' ? (
          <select
            aria-label="Proyecto"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className={`${selectCls} max-w-[220px]`}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : (
          <select
            aria-label="Proyectos del portafolio (selección múltiple)"
            multiple
            value={projectIds}
            onChange={(e) => setProjectIds(Array.from(e.target.selectedOptions, (o) => o.value))}
            className="h-9 max-w-[260px] rounded-md border bg-card px-2 text-[12px]"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <MoreButton
          shown={projectsList.hasMore}
          loading={projectsList.loadingMore}
          onClick={projectsList.loadMore}
          label="Más proyectos"
        />
        <select
          aria-label="Cliente (evolución)"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          className={`${selectCls} max-w-[200px]`}
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <option value="">— Cliente (evolución) —</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.businessName}
            </option>
          ))}
        </select>
        <MoreButton
          shown={clientsList.hasMore}
          loading={clientsList.loadingMore}
          onClick={clientsList.loadMore}
          label="Más clientes"
        />
        <div className="ml-auto flex items-center gap-2">
          <select
            aria-label="Plantilla"
            value={templateId ?? ''}
            onChange={(e) => {
              if (e.target.value) openTemplate(e.target.value);
              else newTemplate();
            }}
            className={`${selectCls} max-w-[200px]`}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <option value="">＋ Nueva plantilla</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <Button
            onClick={save}
            disabled={saving}
            variant="outline"
            className="h-9 gap-1.5 text-[13px]"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Guardar
          </Button>
          <Button
            onClick={exportPdf}
            disabled={exporting || !ctxReady}
            className="h-9 gap-1.5 text-[13px] text-white"
            style={{ background: NAVY }}
          >
            {exporting ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <FileDown className="size-4" />
            )}
            Exportar PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_1fr]">
        <WidgetPalette metrics={catalog} onAdd={addWidget} />

        <div
          className="rounded-xl border"
          style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
        >
          {widgets.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-[var(--ds-fg-muted)]">
              <LayoutGrid className="size-8 opacity-40" />
              <p className="text-[13px]">
                Agrega indicadores desde la izquierda para construir tu reporte.
              </p>
            </div>
          ) : (
            <div ref={containerRef}>
              <GridLayout
                className="layout"
                layout={layout}
                width={width || 800}
                onLayoutChange={onLayoutChange}
                gridConfig={{ cols: 12, rowHeight: 80, margin: [12, 12] }}
                dragConfig={{ handle: '.widget-drag' }}
              >
                {widgets.map((w) => (
                  <div
                    key={w.id}
                    className="overflow-hidden rounded-lg border bg-card"
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    <div
                      className="widget-drag flex cursor-move items-center justify-between gap-2 border-b px-2.5 py-1.5"
                      style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg)' }}
                    >
                      <span className="truncate text-[12px] font-medium text-[var(--ds-fg)]">
                        {w.title}
                      </span>
                      <button
                        type="button"
                        aria-label={`Quitar indicador ${w.title ?? ''}`}
                        onClick={() => removeWidget(w.id)}
                        className="shrink-0 text-[var(--color-status-red)] hover:opacity-80"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                    <div className="h-[calc(100%-32px)] p-1">
                      <WidgetRenderer metricKey={w.metricKey} type={w.type} ctx={ctx} />
                    </div>
                  </div>
                ))}
              </GridLayout>
            </div>
          )}
        </div>
      </div>

      {/* Plantillas guardadas */}
      <section
        className="rounded-xl border bg-card"
        style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        aria-labelledby="saved-templates-title"
      >
        <div
          className="flex items-center gap-2 border-b px-4 py-3"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <FolderOpen className="size-4 text-[var(--ds-fg-muted)]" />
          <h2
            id="saved-templates-title"
            className="text-[12.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ds-fg-muted)]"
          >
            Mis plantillas guardadas{' '}
            {templatesList.totalCount > 0 && `(${templatesList.totalCount})`}
          </h2>
        </div>
        {templatesList.loading ? (
          <div className="flex justify-center py-6">
            <LoadingSpinner size="sm" />
          </div>
        ) : templatesList.error ? (
          <p className="px-4 py-5 text-[12.5px] text-[var(--color-status-red)]">
            No se pudieron cargar las plantillas.
          </p>
        ) : templates.length === 0 ? (
          <p className="px-4 py-5 text-center text-[12.5px] text-[var(--ds-fg-muted)]">
            Aún no guardaste plantillas. Arma un tablero y pulsa «Guardar».
          </p>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--ds-border)' }}>
            {templates.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                style={t.id === templateId ? { background: 'rgb(27 58 92 / 0.05)' } : undefined}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-[var(--ds-fg)]">
                      {t.name}
                    </span>
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                      style={{ background: 'rgb(232 168 56 / 0.18)', color: NAVY }}
                    >
                      {t.scope === 'PROJECT' ? 'Proyecto' : 'Portafolio'}
                    </span>
                    {t.id === templateId && (
                      <span className="text-[10.5px] text-[var(--ds-fg-subtle)]">· abierta</span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--ds-fg-muted)]">
                    {t.layout?.length ?? 0} indicador(es) · actualizada{' '}
                    {new Date(t.updatedAt).toLocaleString('es-BO')}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[11.5px]"
                    disabled={openingId === t.id}
                    onClick={() => openTemplate(t.id)}
                  >
                    {openingId === t.id ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <FolderOpen className="size-3" />
                    )}{' '}
                    Abrir
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[11.5px]"
                    disabled={renderingId === t.id}
                    onClick={() => renderSaved(t)}
                    title="Renderiza con el proyecto/portafolio seleccionado arriba"
                  >
                    {renderingId === t.id ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <FileDown className="size-3" />
                    )}{' '}
                    PDF
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-[var(--color-status-red)]"
                    aria-label={`Eliminar plantilla ${t.name}`}
                    onClick={() => setDeleting(t)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {templatesList.hasMore && (
          <div className="border-t px-4 py-2" style={{ borderColor: 'var(--ds-border)' }}>
            <button
              type="button"
              onClick={templatesList.loadMore}
              disabled={templatesList.loadingMore}
              className="text-[12px] font-medium text-[var(--ds-primary)] hover:underline disabled:opacity-50"
            >
              {templatesList.loadingMore ? 'Cargando…' : 'Cargar más plantillas'}
            </button>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={deleting !== null}
        title="Eliminar plantilla"
        message={`¿Eliminar la plantilla "${deleting?.name ?? ''}"? Esta acción no afecta a los reportes ya exportados.`}
        confirmLabel="Eliminar"
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
