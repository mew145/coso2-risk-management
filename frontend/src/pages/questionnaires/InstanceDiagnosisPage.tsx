import { InferenceTrace } from '@components/expert/InferenceTrace';
import { SensitivityWidget } from '@components/expert/SensitivityWidget';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { api } from '@lib/api';
import { blobErrorMessage, downloadFile } from '@lib/download';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Database,
  FileDown,
  FileSpreadsheet,
  Info,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type {
  ApiResponse,
  ComponentResult,
  ExpertDiagnosis,
  FactorResult,
  Linguistic,
  WorkingMemorySnapshot,
} from '../../types/index.js';

// Motor v3: niveles oficiales de la Tabla Nº 4 (G/CE-018 v2, p. 52)
const ETIQUETA_CGR: Record<Linguistic, string> = {
  Deficiente: 'Ineficaz',
  Aceptable: 'Eficaz con salvedades',
  Satisfactorio: 'Eficaz',
};
function etiqueta(l: Linguistic, cgr: boolean): string {
  return cgr ? ETIQUETA_CGR[l] : l;
}

const TIPO_HECHO_LABEL: Record<string, string> = {
  RESPUESTA: 'Respuestas (hechos iniciales)',
  EFICACIA_PREGUNTA: 'Eficacia 0/1 por pregunta',
  CPO_FACTOR: 'CPO por factor',
  CPO_COMPONENTE: 'CPO por componente',
  CPO_PCI: 'CPO del PCI',
  PERTENENCIA: 'Pertenencias Tabla Nº 4',
  INFERENCIA_COMPONENTE: 'Inferencias por componente',
  INFERENCIA_PCI: 'Inferencia del PCI',
  RECOMENDACION: 'Recomendaciones',
  REGLA_PRODUCCION: 'Reglas de producción por control',
};

const TIPO_DEFICIENCIA_LABEL: Record<string, string> = {
  CONTROL_INEXISTENTE: 'Control inexistente',
  CONTROL_NO_DISENADO: 'Control no diseñado',
  CONTROL_MAL_APLICADO: 'No aplicado o mal aplicado',
  NINGUNA: 'Sin deficiencia',
};
const SIGNIFICATIVIDAD_LABEL: Record<string, string> = {
  MUY_SIGNIFICATIVAS: 'Muy significativas',
  SIGNIFICATIVAS: 'Significativas',
  NO_SIGNIFICATIVAS: 'No significativas',
};

function linguisticClasses(l: Linguistic | 'NoEvaluado'): string {
  if (l === 'NoEvaluado')
    return 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700';
  if (l === 'Deficiente')
    return 'bg-red-100 text-red-700 border-red-300 dark:bg-red-950 dark:text-red-300';
  if (l === 'Aceptable')
    return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300';
  return 'bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300';
}

function barColor(l: Linguistic): string {
  if (l === 'Deficiente') return 'bg-red-500';
  if (l === 'Aceptable') return 'bg-amber-500';
  return 'bg-emerald-500';
}

function LinguisticBadge({
  value,
  evaluated = true,
  cgr = false,
}: {
  value: Linguistic | null;
  evaluated?: boolean;
  cgr?: boolean;
}) {
  if (!evaluated || value === null) {
    return (
      <span
        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${linguisticClasses('NoEvaluado')}`}
      >
        No evaluado
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${linguisticClasses(value)}`}
    >
      {etiqueta(value, cgr)}
    </span>
  );
}

function MembershipBars({
  m,
  cgr = false,
}: {
  m: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  cgr?: boolean;
}) {
  const rows: Array<{ key: Linguistic; val: number }> = [
    { key: 'Deficiente', val: m.Deficiente },
    { key: 'Aceptable', val: m.Aceptable },
    { key: 'Satisfactorio', val: m.Satisfactorio },
  ];
  return (
    <div className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.key} className="flex items-center gap-2 text-xs">
          <span className="w-36 text-muted-foreground">{etiqueta(r.key, cgr)}</span>
          <div className="flex-1 h-2 rounded bg-muted overflow-hidden">
            <div
              className={`h-2 ${barColor(r.key)}`}
              style={{ width: `${Math.round(r.val * 100)}%` }}
            />
          </div>
          <span className="w-10 text-right tabular-nums">{r.val.toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
}

function ComponentFactorTree({
  componentId,
  factors,
  cgr = false,
}: {
  componentId: string;
  factors: FactorResult[];
  cgr?: boolean;
}) {
  const own = factors.filter((f) => f.componentId === componentId);
  const roots = own.filter((f) => f.parentId === null);

  const render = (node: FactorResult, depth: number): React.ReactElement => {
    const children = own.filter((f) => f.parentId === node.factorId);
    return (
      <div key={node.factorId} className="space-y-1">
        <div
          className="flex items-center justify-between gap-3 rounded border bg-muted/20 px-2 py-1.5"
          style={{ marginLeft: `${depth * 16}px` }}
        >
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
              {cgr && node.vo !== undefined && node.vo > 0 && ` (${node.vr}/${node.vo})`}
            </span>
            <LinguisticBadge value={node.linguistic} cgr={cgr} evaluated={node.score !== null} />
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
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const { data } = await api.get<ApiResponse<ExpertDiagnosis>>(
        `/expert/instances/${id}/diagnosis`,
      );
      if (data.success && data.data) setDiagnosis(data.data);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404) setNotFound(true);
      else setError('Error al cargar el diagnóstico');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchDiagnosis();
  }, [fetchDiagnosis]);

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
      // Con responseType 'blob' el JSON de error llega como Blob: parsearlo.
      setError(await blobErrorMessage(err, 'Error al descargar el reporte'));
    } finally {
      setDownloading(null);
    }
  };

  const handleGenerate = async () => {
    if (!id) return;
    setGenerating(true);
    setError(null);
    try {
      const { data } = await api.post<ApiResponse<ExpertDiagnosis>>(
        `/expert/instances/${id}/diagnose`,
      );
      if (data.success && data.data) {
        setDiagnosis(data.data);
        setNotFound(false);
      }
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al generar diagnóstico');
    } finally {
      setGenerating(false);
    }
  };

  if (loading)
    return (
      <div className="flex items-center justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );

  if (notFound) {
    return (
      <div className="space-y-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate(`/questionnaires/instances/${id}`)}
        >
          <ArrowLeft className="size-4" /> Volver
        </Button>
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-4 py-16 text-center">
            <Sparkles className="size-10 text-[#1B3A5C] dark:text-[#E8A838]" />
            <h2 className="text-lg font-semibold">No hay diagnóstico generado</h2>
            <p className="text-sm text-muted-foreground">
              Genera el diagnóstico experto basado en las respuestas del cuestionario.
            </p>
            <Button
              onClick={handleGenerate}
              disabled={generating}
              className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            >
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

  const cgr = diagnosis.engineVersion?.startsWith('v3') ?? false;
  const pci = diagnosis.pciResult ?? null;
  const recsKB = pci?.recomendaciones ?? null;

  return (
    <div className="space-y-6">
      <div>
        <Button
          variant="ghost"
          size="sm"
          className="mb-2"
          onClick={() => navigate(`/questionnaires/instances/${id}`)}
        >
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
              {downloading === 'pdf' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileDown className="size-4" />
              )}
              Descargar PDF
            </Button>
            <Button
              onClick={() => handleDownload('xlsx')}
              disabled={downloading !== null}
              variant="outline"
            >
              {downloading === 'xlsx' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="size-4" />
              )}
              Descargar Excel
            </Button>
            <Button onClick={handleGenerate} disabled={generating} variant="outline">
              {generating ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              Regenerar
            </Button>
          </div>
        </div>
      </div>

      {(() => {
        const evaluatedComps = diagnosis.componentResults.filter((c) => c.score !== null);
        const totalComps = diagnosis.componentResults.length;
        const allEvaluated = evaluatedComps.length === totalComps;
        return (
          <Card>
            <CardContent className="p-6 text-center">
              {pci?.preliminar && (
                <div className="mb-4 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-left text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Diagnóstico preliminar</p>
                    <p className="text-xs">
                      {pci.controlesSinCalificar ?? 'Algunos'} control(es) sin calificar. G/CE-018
                      (p. 49) exige calificar todos los controles; complete el cuestionario y
                      regenere el diagnóstico antes de usarlo en el informe.
                    </p>
                  </div>
                </div>
              )}
              <p className="text-sm uppercase tracking-wide text-muted-foreground">
                Evaluación Global
              </p>
              {(() => {
                // Preferir los datos estructurados del motor v3; el parseo del texto queda para diagnósticos antiguos
                let nivel: string;
                let detalle: string | null;
                if (pci && pci.nivelCGR) {
                  nivel = pci.nivelCGR;
                  detalle = pci.cpo === null ? null : `CPO ${pci.cpo.toFixed(2)}`;
                } else {
                  const i = diagnosis.overallAssessment.indexOf(' (');
                  nivel =
                    i > 0 ? diagnosis.overallAssessment.slice(0, i) : diagnosis.overallAssessment;
                  detalle = i > 0 ? diagnosis.overallAssessment.slice(i + 2, -1) : null;
                }
                return (
                  <>
                    <p className="mt-2 text-4xl font-bold text-[#1B3A5C] dark:text-[#E8A838]">
                      {nivel}
                    </p>
                    {detalle && <p className="mt-1 text-sm text-muted-foreground">{detalle}</p>}
                  </>
                );
              })()}
              {pci && (
                <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <p>
                    {pci.ambito ?? 'Proceso de Control Interno'} · Tabla Nº 4 nítida:{' '}
                    <strong>
                      {pci.nivelTabla4 === 'EFICAZ'
                        ? 'Eficaz'
                        : pci.nivelTabla4 === 'EFICAZ_CON_SALVEDADES'
                          ? 'Eficaz con salvedades'
                          : pci.nivelTabla4 === 'INEFICAZ'
                            ? 'Ineficaz'
                            : 'N/D'}
                    </strong>
                    {' · '}inferencia: <strong>{pci.nivelCGR}</strong>
                  </p>
                  {pci.trace.rules.length > 0 && (
                    <p>
                      Reglas disparadas:{' '}
                      {pci.trace.rules
                        .map(
                          (r) =>
                            `${r.code ?? r.ruleId.slice(0, 8)} (μ ${r.antecedentMu.toFixed(2)})`,
                        )
                        .join(' · ')}
                    </p>
                  )}
                  {pci.ambienteControl && (
                    <p>
                      Ambiente de Control (G/CE-018 p. 53):{' '}
                      {pci.ambienteControl.origen === 'INSTANCIA' &&
                        `evaluado en este formulario (CPO ${pci.ambienteControl.cpo?.toFixed(2) ?? 'N/D'})`}
                      {pci.ambienteControl.origen === 'PROYECTO' &&
                        `tomado del diagnóstico F-6209 del proyecto (CPO ${pci.ambienteControl.cpo?.toFixed(2) ?? 'N/D'})`}
                      {pci.ambienteControl.origen === 'NO_DISPONIBLE' &&
                        'sin diagnóstico F-6209 en el proyecto — diagnostique primero el Ambiente de Control'}
                    </p>
                  )}
                  <p className="inline-flex items-center gap-1">
                    <BookOpen className="size-3" /> Base de conocimiento: {pci.kbFuente} ·{' '}
                    {pci.kbVersion}
                    {pci.kbHash ? ` · huella ${pci.kbHash}` : ''}
                  </p>
                </div>
              )}
              {!allEvaluated && (
                <p className="mt-3 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-md px-3 py-2 inline-block">
                  ⚠ Evaluación parcial: {evaluatedComps.length} de {totalComps} componentes
                  evaluados. Los componentes sin respuestas no se contabilizan.
                </p>
              )}
            </CardContent>
          </Card>
        );
      })()}

      <div>
        <h2 className="mb-3 text-lg font-semibold">Componentes</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {diagnosis.componentResults.map((c: ComponentResult) => {
            // Sin datos (VO = 0) → "No evaluado". Si ninguna regla dispara, el motor usa la Tabla Nº 4 igual.
            const evaluated = c.score !== null;
            return (
              <Card key={c.componentId} className={!evaluated ? 'opacity-75' : ''}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-[#1B3A5C] dark:text-[#E8A838]">
                      {c.name}
                    </h3>
                    <LinguisticBadge value={c.linguistic} evaluated={evaluated} cgr={cgr} />
                  </div>
                  <div className="flex items-baseline gap-3">
                    <span className="text-2xl font-bold tabular-nums">
                      {c.score === null ? 'N/D' : c.score.toFixed(2)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {cgr ? `CPO${c.vo ? ` (${c.vr}/${c.vo})` : ''} · ` : ''}crisp:{' '}
                      {c.crispFuzzy.toFixed(2)} · reglas: {c.rulesFired}
                    </span>
                  </div>
                  {!evaluated ? (
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
                      <p className="font-medium">Componente sin datos suficientes</p>
                      <p className="mt-0.5">
                        No hay respuestas registradas para los factores de este componente. El motor
                        no puede emitir clasificación.
                      </p>
                    </div>
                  ) : (
                    <MembershipBars m={c.memberships} cgr={cgr} />
                  )}
                  {evaluated && c.deficiencias && c.deficiencias.controlesEvaluados > 0 && (
                    <DeficienciasResumen d={c.deficiencias} />
                  )}
                </CardContent>
              </Card>
            );
          })}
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
                <ComponentFactorTree
                  componentId={c.componentId}
                  factors={diagnosis.factorResults}
                  cgr={cgr}
                />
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
            {recsKB ? (
              recsKB.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sin recomendaciones.</p>
              ) : (
                <ul className="space-y-3">
                  {recsKB.map((r, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: Lista de solo lectura sin id estable; no se reordena ni mantiene estado por ítem
                    <li key={`${r.code}-${i}`} className="flex items-start gap-2 text-sm">
                      {r.severity === 'critical' ? (
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" />
                      ) : (
                        <Info className="mt-0.5 size-4 shrink-0 text-amber-600" />
                      )}
                      <div>
                        <p>{r.texto}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          <span className="font-mono">{r.code}</span>
                          {r.fuente ? ` · ${r.fuente}` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )
            ) : diagnosis.recommendations.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin recomendaciones.</p>
            ) : (
              <ul className="space-y-2">
                {diagnosis.recommendations.map((r, i) => {
                  const isWarn = r.startsWith('Fortalecer') || r.startsWith('Factor crítico');
                  return (
                    // biome-ignore lint/suspicious/noArrayIndexKey: Lista de solo lectura sin id estable; no se reordena ni mantiene estado por ítem
                    <li key={i} className="flex items-start gap-2 text-sm">
                      {isWarn ? (
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" />
                      ) : (
                        <Info className="mt-0.5 size-4 shrink-0 text-amber-600" />
                      )}
                      <span>{r}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {diagnosis.workingMemory && <WorkingMemoryPanel wm={diagnosis.workingMemory} />}
    </div>
  );
}

function DeficienciasResumen({ d }: { d: NonNullable<ComponentResult['deficiencias']> }) {
  const tipos = Object.entries(d.porTipo).filter(([t]) => t !== 'NINGUNA');
  const reglas = Object.entries(d.reglasDisparadas).sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className="rounded-md border px-3 py-2 text-xs space-y-1.5">
      <p className="font-medium text-foreground">
        Reglas de producción · {d.controlesEvaluados} controles evaluados
      </p>
      {tipos.length === 0 ? (
        <p className="text-muted-foreground">
          Sin deficiencias (Tabla Nº 5: diseño SI y eficacia 1).
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {tipos.map(([t, n]) => (
            <span key={t} className="rounded border bg-muted/40 px-1.5 py-0.5">
              {TIPO_DEFICIENCIA_LABEL[t] ?? t}: <strong className="tabular-nums">{n}</strong>
            </span>
          ))}
          {Object.entries(d.porSignificatividad).map(([s, n]) => (
            <span
              key={s}
              className="rounded border border-[#E8A838]/50 bg-[#E8A838]/10 px-1.5 py-0.5"
            >
              {SIGNIFICATIVIDAD_LABEL[s] ?? s}: <strong className="tabular-nums">{n}</strong>
            </span>
          ))}
        </div>
      )}
      <p className="font-mono text-[10px] text-muted-foreground">
        {reglas.map(([code, n]) => `${code}×${n}`).join(' · ')}
      </p>
    </div>
  );
}

function WorkingMemoryPanel({ wm }: { wm: WorkingMemorySnapshot }) {
  // Se listan los hechos derivados de nivel agregado; los de pregunta solo se cuentan (pueden ser cientos)
  const visibles = wm.hechos.filter(
    (h) => !['RESPUESTA', 'EFICACIA_PREGUNTA', 'PERTENENCIA', 'REGLA_PRODUCCION'].includes(h.tipo),
  );
  return (
    <div>
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
        <Database className="size-5 text-[#1B3A5C] dark:text-[#E8A838]" /> Memoria de trabajo
      </h2>
      <Card>
        <CardContent className="space-y-4 p-5">
          <p className="text-sm text-muted-foreground">
            Hechos del caso usados por el motor de inferencia: {wm.totalHechos} en total, en el
            orden en que se derivaron.
          </p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(wm.porTipo).map(([tipo, n]) => (
              <span key={tipo} className="rounded-md border bg-muted/30 px-2 py-1 text-xs">
                {TIPO_HECHO_LABEL[tipo] ?? tipo}: <strong className="tabular-nums">{n}</strong>
              </span>
            ))}
          </div>
          <details className="rounded-md border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium hover:bg-muted/50">
              Ver hechos derivados ({visibles.length})
            </summary>
            <div className="max-h-[480px] overflow-auto border-t">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="px-3 py-1.5 font-medium">#</th>
                    <th className="px-3 py-1.5 font-medium">Tipo</th>
                    <th className="px-3 py-1.5 font-medium">Hecho</th>
                    <th className="px-3 py-1.5 font-medium">Derivado por</th>
                    <th className="px-3 py-1.5 font-medium">Fuente</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {visibles.map((h) => (
                    <tr key={h.clave} className="align-top hover:bg-muted/20">
                      <td className="px-3 py-1.5 tabular-nums text-muted-foreground">{h.orden}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        {TIPO_HECHO_LABEL[h.tipo] ?? h.tipo}
                      </td>
                      <td className="px-3 py-1.5">
                        <HechoValor valor={h.valor} />
                      </td>
                      <td className="px-3 py-1.5 font-mono whitespace-nowrap">{h.derivadoPor}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{h.fuente ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}

function HechoValor({ valor }: { valor: unknown }) {
  if (valor === null || typeof valor !== 'object') return <span>{String(valor)}</span>;
  const v = valor as Record<string, unknown>;
  const nombre = (v.componente ?? v.factor ?? null) as string | null;
  const partes: string[] = [];
  if (typeof v.cpo === 'number') partes.push(`CPO ${v.cpo.toFixed(2)}`);
  if (typeof v.vr === 'number' && typeof v.vo === 'number') partes.push(`VR ${v.vr} / VO ${v.vo}`);
  if (typeof v.nivel === 'string') partes.push(v.nivel);
  if (typeof v.texto === 'string') partes.push(v.texto);
  return (
    <span>
      {nombre && <strong>{nombre}: </strong>}
      {partes.length > 0 ? (
        partes.join(' · ')
      ) : (
        <code className="text-[10px]">{JSON.stringify(valor)}</code>
      )}
    </span>
  );
}
