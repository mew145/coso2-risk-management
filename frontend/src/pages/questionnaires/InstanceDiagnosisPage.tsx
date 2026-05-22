import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw, AlertTriangle, Info, Loader2, Sparkles, FileDown, FileSpreadsheet } from 'lucide-react';
import { api } from '@lib/api';
import { downloadFile } from '@lib/download';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { InferenceTrace } from '@components/expert/InferenceTrace';
import { SensitivityWidget } from '@components/expert/SensitivityWidget';
import type {
  ApiResponse,
  ComponentResult,
  ExpertDiagnosis,
  FactorResult,
  Linguistic,
} from '../../types/index.js';

function linguisticClasses(l: Linguistic): string {
  if (l === 'Deficiente') return 'bg-red-100 text-red-700 border-red-300 dark:bg-red-950 dark:text-red-300';
  if (l === 'Aceptable') return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300';
  return 'bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300';
}

function barColor(l: Linguistic): string {
  if (l === 'Deficiente') return 'bg-red-500';
  if (l === 'Aceptable') return 'bg-amber-500';
  return 'bg-emerald-500';
}

function LinguisticBadge({ value }: { value: Linguistic }) {
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${linguisticClasses(value)}`}>
      {value}
    </span>
  );
}

function MembershipBars({ m }: { m: { Deficiente: number; Aceptable: number; Satisfactorio: number } }) {
  const rows: Array<{ key: Linguistic; val: number }> = [
    { key: 'Deficiente', val: m.Deficiente },
    { key: 'Aceptable', val: m.Aceptable },
    { key: 'Satisfactorio', val: m.Satisfactorio },
  ];
  return (
    <div className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.key} className="flex items-center gap-2 text-xs">
          <span className="w-24 text-muted-foreground">{r.key}</span>
          <div className="flex-1 h-2 rounded bg-muted overflow-hidden">
            <div className={`h-2 ${barColor(r.key)}`} style={{ width: `${Math.round(r.val * 100)}%` }} />
          </div>
          <span className="w-10 text-right tabular-nums">{r.val.toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
}

function ComponentFactorTree({ componentId, factors }: { componentId: string; factors: FactorResult[] }) {
  const own = factors.filter((f) => f.componentId === componentId);
  const roots = own.filter((f) => f.parentId === null);

  const render = (node: FactorResult, depth: number): React.ReactElement => {
    const children = own.filter((f) => f.parentId === node.factorId);
    return (
      <div key={node.factorId} className="space-y-1">
        <div className="flex items-center justify-between gap-3 rounded border bg-muted/20 px-2 py-1.5" style={{ marginLeft: `${depth * 16}px` }}>
          <div className="flex items-center gap-2 min-w-0">
            {node.code && (
              <span className="rounded bg-[#1B3A5C]/10 px-1.5 py-0.5 text-[10px] font-mono text-[#1B3A5C] dark:bg-[#E8A838]/10 dark:text-[#E8A838]">
                {node.code}
              </span>
            )}
            <span className="truncate text-sm">{node.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs tabular-nums text-muted-foreground">
              {node.score === null ? 'N/D' : node.score.toFixed(2)}
            </span>
            <LinguisticBadge value={node.linguistic} />
          </div>
        </div>
        {children.map((c) => render(c, depth + 1))}
      </div>
    );
  };

  return <div className="space-y-1">{roots.map((r) => render(r, 0))}</div>;
}

export default function InstanceDiagnosisPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [diagnosis, setDiagnosis] = useState<ExpertDiagnosis | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [downloading, setDownloading] = useState<'pdf' | 'xlsx' | null>(null);

  const fetchDiagnosis = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError(null); setNotFound(false);
    try {
      const { data } = await api.get<ApiResponse<ExpertDiagnosis>>(`/expert/instances/${id}/diagnosis`);
      if (data.success && data.data) setDiagnosis(data.data);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404) setNotFound(true);
      else setError('Error al cargar el diagnóstico');
    } finally { setLoading(false); }
  }, [id]);

  useEffect(() => { fetchDiagnosis(); }, [fetchDiagnosis]);

  const handleDownload = async (kind: 'pdf' | 'xlsx') => {
    if (!id) return;
    setDownloading(kind);
    setError(null);
    try {
      if (kind === 'pdf') {
        await downloadFile(`/reports/instances/${id}/diagnosis.pdf`, `diagnostico-${id}.pdf`);
      } else {
        await downloadFile(`/reports/instances/${id}/responses.xlsx`, `respuestas-${id}.xlsx`);
      }
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al descargar el reporte');
    } finally {
      setDownloading(null);
    }
  };

  const handleGenerate = async () => {
    if (!id) return;
    setGenerating(true); setError(null);
    try {
      const { data } = await api.post<ApiResponse<ExpertDiagnosis>>(`/expert/instances/${id}/diagnose`);
      if (data.success && data.data) {
        setDiagnosis(data.data);
        setNotFound(false);
      }
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al generar diagnóstico');
    } finally { setGenerating(false); }
  };

  if (loading) return <div className="flex items-center justify-center py-12"><LoadingSpinner size="lg" /></div>;

  if (notFound) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => navigate(`/questionnaires/instances/${id}`)}>
          <ArrowLeft className="size-4" /> Volver
        </Button>
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-4 py-16 text-center">
            <Sparkles className="size-10 text-[#1B3A5C] dark:text-[#E8A838]" />
            <h2 className="text-lg font-semibold">No hay diagnóstico generado</h2>
            <p className="text-sm text-muted-foreground">Genera el diagnóstico experto basado en las respuestas del cuestionario.</p>
            <Button onClick={handleGenerate} disabled={generating} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
              {generating && <Loader2 className="size-4 animate-spin" />}
              Generar Diagnóstico
            </Button>
            {error && <ErrorMessage message={error} />}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error && !diagnosis) return <ErrorMessage message={error} />;
  if (!diagnosis) return null;

  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" size="sm" className="mb-2" onClick={() => navigate(`/questionnaires/instances/${id}`)}>
          <ArrowLeft className="size-4" /> Volver
        </Button>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Diagnóstico Experto</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Generado: {new Date(diagnosis.createdAt).toLocaleString()}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => handleDownload('pdf')}
              disabled={downloading !== null}
              className="bg-[#E8A838] text-white hover:bg-[#E8A838]/90"
            >
              {downloading === 'pdf' ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4" />}
              Descargar PDF
            </Button>
            <Button
              onClick={() => handleDownload('xlsx')}
              disabled={downloading !== null}
              variant="outline"
            >
              {downloading === 'xlsx' ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />}
              Descargar Excel
            </Button>
            <Button onClick={handleGenerate} disabled={generating} variant="outline">
              {generating ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              Regenerar
            </Button>
          </div>
        </div>
      </div>

      <Card>
        <CardContent className="p-6 text-center">
          <p className="text-sm uppercase tracking-wide text-muted-foreground">Evaluación Global</p>
          <p className="mt-2 text-4xl font-bold text-[#1B3A5C] dark:text-[#E8A838]">{diagnosis.overallAssessment}</p>
        </CardContent>
      </Card>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Componentes</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {diagnosis.componentResults.map((c: ComponentResult) => (
            <Card key={c.componentId}>
              <CardContent className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#1B3A5C] dark:text-[#E8A838]">{c.name}</h3>
                  <LinguisticBadge value={c.linguistic} />
                </div>
                <div className="flex items-baseline gap-3">
                  <span className="text-2xl font-bold tabular-nums">
                    {c.score === null ? 'N/D' : c.score.toFixed(2)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    crisp: {c.crispFuzzy.toFixed(2)} · reglas: {c.rulesFired}
                  </span>
                </div>
                <MembershipBars m={c.memberships} />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Factores</h2>
        <div className="space-y-3">
          {diagnosis.componentResults.map((c) => (
            <details key={c.componentId} className="rounded-md border bg-card">
              <summary className="cursor-pointer px-4 py-3 font-medium hover:bg-muted/50">
                {c.name}
              </summary>
              <div className="border-t p-3">
                <ComponentFactorTree componentId={c.componentId} factors={diagnosis.factorResults} />
              </div>
            </details>
          ))}
        </div>
      </div>

      {diagnosis.firingTrace && diagnosis.firingTrace.length > 0 && (
        <div>
          <h2 className="mb-3 text-lg font-semibold">Trazabilidad de Inferencia</h2>
          <InferenceTrace
            componentResults={diagnosis.componentResults}
            firingTrace={diagnosis.firingTrace}
            uncertainty={diagnosis.uncertainty ?? {}}
            warnings={diagnosis.warnings ?? []}
          />
        </div>
      )}

      {diagnosis.firingTrace && diagnosis.firingTrace.length > 0 && (
        <div>
          <h2 className="mb-3 text-lg font-semibold">Análisis de Sensibilidad</h2>
          <SensitivityWidget instanceId={id!} factorResults={diagnosis.factorResults} />
        </div>
      )}

      <div>
        <h2 className="mb-3 text-lg font-semibold">Recomendaciones</h2>
        <Card>
          <CardContent className="p-5">
            {diagnosis.recommendations.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin recomendaciones.</p>
            ) : (
              <ul className="space-y-2">
                {diagnosis.recommendations.map((r, i) => {
                  const isWarn = r.startsWith('Fortalecer') || r.startsWith('Factor crítico');
                  return (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      {isWarn
                        ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" />
                        : <Info className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                      <span>{r}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
