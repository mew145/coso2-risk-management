import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Brain, Loader2, Plus, Save, Trash2, Sliders, Network, Settings, ChevronRight,
  Info, Sparkles, CheckCircle2, ArrowRight, Lightbulb, Power, PowerOff,
} from 'lucide-react';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Card, CardContent } from '@components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@components/ui/tabs';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectGroup, SelectGroupLabel,
} from '@components/ui/select';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { MFVisualizer } from '@components/expert/MFVisualizer';
import { RuleNodeEditor } from '@components/expert/RuleNodeEditor';
import type { RuleNode } from '@components/expert/RuleNodeEditor';
import type { ApiResponse } from '../../types/index.js';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CosoComponent {
  id: string;
  name: string;
  orderIndex: number;
}

interface Factor {
  id: string;
  name: string;
  code?: string | null;
  componentId: string;
}

interface MFConfig {
  id: string;
  factorId: string;
  name: string;
  type: string;
  parameters: number[];
}

interface FuzzyRule {
  id: string;
  componentId: string;
  antecedents: RuleNode;
  consequent: { linguisticValue: string };
  weight: number;
  isActive: boolean;
}

interface EngineConfig {
  id: string;
  componentId: string;
  tNorm: string;
  tConorm: string;
  defuzzMethod: string;
  aggregationOperator: string;
}

const MF_TYPES = ['triangular', 'trapezoidal', 'gaussian', 'bell', 'singleton'] as const;
const LINGUISTIC = ['Deficiente', 'Aceptable', 'Satisfactorio'] as const;
const LINGUISTIC_COLORS: Record<string, { bg: string; fg: string; ring: string }> = {
  Deficiente: { bg: 'bg-red-50 dark:bg-red-950/30', fg: 'text-red-700 dark:text-red-300', ring: 'ring-red-200 dark:ring-red-900' },
  Aceptable: { bg: 'bg-amber-50 dark:bg-amber-950/30', fg: 'text-amber-700 dark:text-amber-300', ring: 'ring-amber-200 dark:ring-amber-900' },
  Satisfactorio: { bg: 'bg-emerald-50 dark:bg-emerald-950/30', fg: 'text-emerald-700 dark:text-emerald-300', ring: 'ring-emerald-200 dark:ring-emerald-900' },
};

const T_NORMS = ['min', 'product', 'lukasiewicz'] as const;
const T_CONORMS = ['max', 'bounded_sum', 'algebraic_sum'] as const;
const DEFUZZ_METHODS = ['centroid', 'mom', 'som', 'lom', 'bisector', 'weighted_avg'] as const;
const AGG_OPS = ['owa', 'weighted_mean', 'min', 'max'] as const;

// Diccionario de explicaciones para cada operador
const OPERATOR_INFO: Record<string, { label: string; desc: string }> = {
  min: { label: 'Mínimo (Zadeh)', desc: 'AND difuso clásico. Más conservador.' },
  product: { label: 'Producto', desc: 'AND difuso suave. Penaliza valores bajos gradualmente.' },
  lukasiewicz: { label: 'Łukasiewicz', desc: 'AND difuso estricto. max(0, a+b-1).' },
  max: { label: 'Máximo (Zadeh)', desc: 'OR difuso clásico.' },
  bounded_sum: { label: 'Suma acotada', desc: 'OR estricto. min(1, a+b).' },
  algebraic_sum: { label: 'Suma probabilística', desc: 'OR suave. a+b-a·b.' },
  centroid: { label: 'Centroide', desc: 'Centro de gravedad. Suave, balanceado.' },
  mom: { label: 'Media de máximos', desc: 'Promedio del rango con μ máximo.' },
  som: { label: 'Menor de máximos', desc: 'Valor más bajo con μ máximo.' },
  lom: { label: 'Mayor de máximos', desc: 'Valor más alto con μ máximo.' },
  bisector: { label: 'Bisector', desc: 'Divide el área en dos partes iguales.' },
  weighted_avg: { label: 'Promedio ponderado', desc: 'Por centros de MF de salida.' },
  owa: { label: 'OWA', desc: 'Ordered Weighted Averaging. Agrega scores ponderados.' },
  weighted_mean: { label: 'Media ponderada', desc: 'Promedio por pesos.' },
};

// ─── Reusable UI bits ─────────────────────────────────────────────────────────

const SELECT_CLS = 'rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8A838]/50 transition-colors';

function InfoBanner({ icon: Icon, title, children }: { icon: typeof Info; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-lg border border-[#E8A838]/30 bg-[#FEF7E6] dark:border-[#E8A838]/20 dark:bg-[#E8A838]/5 p-4">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#E8A838]/20 text-[#C68A1F] dark:text-[#E8A838]">
        <Icon className="size-5" />
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <p className="font-semibold text-[#1B3A5C] dark:text-[#E8A838]">{title}</p>
        <div className="text-foreground/80 leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

function EmptyState({
  icon: Icon, title, description, hint,
}: { icon: typeof Sparkles; title: string; description: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 px-6 py-12 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-[#1B3A5C]/10 text-[#1B3A5C] dark:text-[#E8A838]">
        <Icon className="size-7" />
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="max-w-md text-sm text-muted-foreground">{description}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground/70 italic">{hint}</p>}
    </div>
  );
}

function PipelineStep({
  index, icon: Icon, title, desc, active,
}: { index: number; icon: typeof Sliders; title: string; desc: string; active: boolean }) {
  return (
    <div className={`flex gap-3 rounded-lg border p-3 transition-colors h-full ${active ? 'border-[#E8A838] bg-[#FEF7E6] dark:bg-[#E8A838]/10 shadow-sm' : 'border-border bg-card hover:border-[#E8A838]/40'}`}>
      <div className={`flex size-10 shrink-0 items-center justify-center rounded-md ${active ? 'bg-[#E8A838] text-white' : 'bg-muted text-muted-foreground'}`}>
        <Icon className="size-5" />
      </div>
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className={`text-[10px] font-bold tracking-widest ${active ? 'text-[#C68A1F] dark:text-[#E8A838]' : 'text-muted-foreground'}`}>PASO {String(index).padStart(2, '0')}</span>
        <p className="text-sm font-semibold text-foreground truncate">{title}</p>
        <p className="text-xs text-muted-foreground line-clamp-2">{desc}</p>
      </div>
    </div>
  );
}

// ─── MFs Tab ──────────────────────────────────────────────────────────────────

const DEFAULT_PARAMS = (name: typeof LINGUISTIC[number]): number[] =>
  name === 'Deficiente' ? [0, 0, 0.5] : name === 'Aceptable' ? [0.3, 0.5, 0.7] : [0.5, 1, 1];

const PARAM_LABELS: Record<string, string[]> = {
  triangular: ['inicio', 'pico', 'fin'],
  trapezoidal: ['inicio', 'pico1', 'pico2', 'fin'],
  gaussian: ['centro', 'σ (ancho)'],
  bell: ['centro', 'ancho', 'pendiente'],
  singleton: ['valor'],
};

function MFEditor({
  name, existing, factorId, saving, onSave,
}: {
  name: typeof LINGUISTIC[number];
  existing: MFConfig | undefined;
  factorId: string;
  saving: boolean;
  onSave: (mf: { factorId: string; name: string; type: string; parameters: number[] }) => void;
}) {
  const [type, setType] = useState<string>(existing?.type ?? 'triangular');
  const [params, setParams] = useState<number[]>(existing?.parameters ?? DEFAULT_PARAMS(name));

  useEffect(() => {
    setType(existing?.type ?? 'triangular');
    setParams(existing?.parameters ?? DEFAULT_PARAMS(name));
  }, [existing, name]);

  const colors = LINGUISTIC_COLORS[name]!;
  const paramLabels = PARAM_LABELS[type] ?? params.map((_, i) => `p${i + 1}`);
  const isCustom = existing !== undefined;

  return (
    <div className={`rounded-lg border p-4 ${colors.bg} ${isCustom ? `ring-1 ${colors.ring}` : ''}`}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className={`size-2 rounded-full ${name === 'Deficiente' ? 'bg-red-500' : name === 'Aceptable' ? 'bg-amber-500' : 'bg-emerald-500'}`} />
          <p className={`text-sm font-semibold ${colors.fg}`}>{name}</p>
          {isCustom && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-3" />
              configurada
            </span>
          )}
        </div>
        <Button
          size="sm"
          className="h-8 bg-[#1B3A5C] text-white hover:bg-[#15304d]"
          disabled={saving}
          onClick={() => onSave({ factorId, name, type, parameters: params })}
        >
          {saving ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Save className="mr-1 size-3.5" />}
          Guardar
        </Button>
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Tipo de función</label>
          <div className="w-full max-w-xs">
            <Select
              value={type}
              onValueChange={(v) => {
                setType(v);
                const labels = PARAM_LABELS[v] ?? [];
                setParams((prev) => labels.map((_, i) => prev[i] ?? 0));
              }}
            >
              <SelectTrigger className="h-9">
                <SelectValue placeholder="Tipo…" />
              </SelectTrigger>
              <SelectContent>
                {MF_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {paramLabels.map((lbl, i) => (
            <div key={i} className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">{lbl}</label>
              <Input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={params[i] ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setParams((prev) => prev.map((p, j) => j === i ? v : p));
                }}
                className="h-8 text-sm font-mono"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function FactorMFsTab({ factors, components }: { factors: Factor[]; components: CosoComponent[] }) {
  const [selectedFactor, setSelectedFactor] = useState('');
  const [mfs, setMfs] = useState<MFConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const factorsByComponent = useMemo(() => {
    const map = new Map<string, Factor[]>();
    for (const f of factors) {
      if (!map.has(f.componentId)) map.set(f.componentId, []);
      map.get(f.componentId)!.push(f);
    }
    return map;
  }, [factors]);

  const loadMFs = async (factorId: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<MFConfig[]>>(`/expert-admin/mfs/factor/${factorId}`);
      if (data.success && data.data) setMfs(data.data);
    } catch { setError('Error al cargar las funciones de pertenencia.'); }
    finally { setLoading(false); }
  };

  const handleFactorChange = (fid: string) => {
    setSelectedFactor(fid);
    if (fid) void loadMFs(fid);
    else setMfs([]);
  };

  const saveMF = async (mf: { factorId: string; name: string; type: string; parameters: number[] }) => {
    setSaving(mf.name);
    setError(null);
    try {
      await api.put('/expert-admin/mfs/factor', mf);
      await loadMFs(mf.factorId);
    } catch { setError('Error al guardar la función. Verifica los parámetros.'); }
    finally { setSaving(null); }
  };

  const mfsForViz = LINGUISTIC.map((name) => {
    const found = mfs.find((m) => m.name === name);
    return found ? { name, type: found.type, params: found.parameters } : { name, type: 'triangular', params: DEFAULT_PARAMS(name) };
  });

  const customCount = mfs.filter((m) => LINGUISTIC.includes(m.name as typeof LINGUISTIC[number])).length;

  return (
    <div className="space-y-5">
      <InfoBanner icon={Sliders} title="¿Qué se configura aquí?">
        Cada <strong>factor</strong> evaluado (ej. <em>Integridad y valores éticos</em>) tiene un score [0–1] producido por las respuestas del cuestionario.
        Para que el motor difuso interprete ese número en lenguaje natural (Deficiente / Aceptable / Satisfactorio), necesita <strong>funciones de pertenencia (MF)</strong>.
        Si no defines MFs custom, se usan triangulares por defecto.
      </InfoBanner>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Factor a configurar</label>
        <Select value={selectedFactor} onValueChange={handleFactorChange}>
          <SelectTrigger>
            <SelectValue
              placeholder="Selecciona un factor…"
              displayMap={(v) => {
                const f = factors.find((ff) => ff.id === v);
                if (!f) return '';
                return <>{f.code ? <span className="font-mono text-muted-foreground mr-2">{f.code}</span> : null}{f.name}</>;
              }}
            />
          </SelectTrigger>
          <SelectContent>
            {Array.from(factorsByComponent.entries()).map(([cid, fs]) => {
              const comp = components.find((c) => c.id === cid);
              return (
                <SelectGroup key={cid}>
                  <SelectGroupLabel>{comp?.name ?? 'Componente'}</SelectGroupLabel>
                  {fs.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.code ? <span className="font-mono text-muted-foreground mr-2">{f.code}</span> : null}
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      {error && <ErrorMessage message={error} />}

      {!selectedFactor && !loading && (
        <EmptyState
          icon={Sliders}
          title="Selecciona un factor para empezar"
          description="Al elegir un factor verás las tres funciones de pertenencia (Deficiente, Aceptable, Satisfactorio) y podrás ajustar sus parámetros."
          hint="Tip: empieza por factores con resultados consistentemente extremos para refinar el motor."
        />
      )}

      {loading && <div className="flex justify-center py-8"><LoadingSpinner size="md" /></div>}

      {selectedFactor && !loading && (
        <>
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Vista previa</p>
                <p className="text-sm text-muted-foreground/80">Cómo el motor interpretará scores [0–1] en este factor</p>
              </div>
              <span className="text-xs text-muted-foreground">
                {customCount > 0 ? <span className="text-emerald-600 dark:text-emerald-400 font-medium">{customCount}/3 personalizadas</span> : 'Usando defaults'}
              </span>
            </div>
            <div className="flex justify-center bg-muted/20 rounded-md py-3">
              <MFVisualizer mfs={mfsForViz} width={420} height={120} />
            </div>
          </div>

          <div className="space-y-3">
            {LINGUISTIC.map((name) => (
              <MFEditor
                key={name}
                name={name}
                existing={mfs.find((m) => m.name === name)}
                factorId={selectedFactor}
                saving={saving === name}
                onSave={saveMF}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Rules Tab ────────────────────────────────────────────────────────────────

function renderAntecedent(node: RuleNode, factors: Factor[]): string {
  if (node.type === 'TERM') {
    const f = factors.find((ff) => ff.id === node.factorId);
    return `${f ? (f.code ? `${f.code}` : f.name) : '?'} es ${node.linguisticValue}`;
  }
  if (node.type === 'AND' || node.type === 'OR') {
    const children = node.children?.map((c) => renderAntecedent(c, factors)) ?? [];
    return `(${children.join(` ${node.type === 'AND' ? 'Y' : 'O'} `)})`;
  }
  if (node.type === 'NOT') {
    return `NO ${node.child ? renderAntecedent(node.child, factors) : '?'}`;
  }
  return '?';
}

function RulesTab({ components, factors }: { components: CosoComponent[]; factors: Factor[] }) {
  const [selectedComponent, setSelectedComponent] = useState('');
  const [rules, setRules] = useState<FuzzyRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newRule, setNewRule] = useState<{ antecedent: RuleNode; consequent: string; weight: number } | null>(null);

  const loadRules = async (cid: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<FuzzyRule[]>>(`/expert-admin/rules/component/${cid}`);
      if (data.success && data.data) setRules(data.data);
    } catch { setError('Error al cargar las reglas.'); }
    finally { setLoading(false); }
  };

  const handleComponentChange = (cid: string) => {
    setSelectedComponent(cid);
    setNewRule(null);
    if (cid) void loadRules(cid);
    else setRules([]);
  };

  const deleteRule = async (id: string) => {
    if (!confirm('¿Eliminar esta regla? La acción no se puede deshacer.')) return;
    try {
      await api.delete(`/expert-admin/rules/${id}`);
      setRules((prev) => prev.filter((r) => r.id !== id));
    } catch { setError('Error al eliminar la regla.'); }
  };

  const toggleActive = async (rule: FuzzyRule) => {
    try {
      await api.put(`/expert-admin/rules/${rule.id}`, { isActive: !rule.isActive });
      setRules((prev) => prev.map((r) => r.id === rule.id ? { ...r, isActive: !r.isActive } : r));
    } catch { setError('Error al actualizar la regla.'); }
  };

  const saveNewRule = async () => {
    if (!newRule || !selectedComponent) return;
    setSaving(true);
    setError(null);
    try {
      await api.post('/expert-admin/rules', {
        componentId: selectedComponent,
        antecedents: newRule.antecedent,
        consequent: { linguisticValue: newRule.consequent },
        weight: newRule.weight,
      });
      await loadRules(selectedComponent);
      setNewRule(null);
    } catch { setError('Error al crear la regla. Revisa los factores y valores.'); }
    finally { setSaving(false); }
  };

  const activeRules = rules.filter((r) => r.isActive).length;

  return (
    <div className="space-y-5">
      <InfoBanner icon={Network} title="¿Qué son las reglas de inferencia?">
        Reglas <strong>SI ... ENTONCES</strong> que el motor evalúa para clasificar el componente.
        Ej.: <em>SI «Ambiente de control» es Deficiente Y «Riesgos» es Deficiente ENTONCES Componente = Deficiente</em>.
        El motor activa las reglas que matchean (parcial o totalmente) y agrega los resultados via defuzzificación.
      </InfoBanner>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Componente COSO II</label>
        <Select value={selectedComponent} onValueChange={handleComponentChange}>
          <SelectTrigger>
            <SelectValue
              placeholder="Selecciona un componente…"
              displayMap={(v) => components.find((c) => c.id === v)?.name ?? ''}
            />
          </SelectTrigger>
          <SelectContent>
            {components.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {error && <ErrorMessage message={error} />}

      {!selectedComponent && !loading && (
        <EmptyState
          icon={Network}
          title="Selecciona un componente"
          description="Cada componente COSO II tiene su propio conjunto de reglas difusas. Al elegir uno verás todas sus reglas activas e inactivas."
        />
      )}

      {loading && <div className="flex justify-center py-8"><LoadingSpinner size="md" /></div>}

      {selectedComponent && !loading && (
        <>
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div className="flex items-baseline gap-3">
              <p className="text-sm font-semibold text-foreground">{rules.length} regla(s) configurada(s)</p>
              {activeRules < rules.length && (
                <p className="text-xs text-muted-foreground">· {activeRules} activas, {rules.length - activeRules} deshabilitadas</p>
              )}
            </div>
            {!newRule && (
              <Button
                size="sm"
                className="bg-[#E8A838] text-white hover:bg-[#d4952a]"
                onClick={() => setNewRule({ antecedent: { type: 'TERM', factorId: '', linguisticValue: 'Deficiente' }, consequent: 'Deficiente', weight: 1 })}
              >
                <Plus className="mr-1 size-4" /> Nueva regla
              </Button>
            )}
          </div>

          {rules.length === 0 && (
            <EmptyState
              icon={Lightbulb}
              title="Sin reglas para este componente"
              description="Para que el motor pueda clasificar este componente, define al menos una regla. Empieza con casos extremos: SI todos los factores son Deficientes ENTONCES Deficiente."
              hint="Las reglas se evalúan en paralelo y se agregan; no hay orden de prioridad."
            />
          )}

          <div className="space-y-2">
            {rules.map((rule, idx) => {
              const colors = LINGUISTIC_COLORS[rule.consequent.linguisticValue] ?? LINGUISTIC_COLORS.Aceptable!;
              return (
                <div
                  key={rule.id}
                  className={`rounded-lg border p-4 transition-opacity ${rule.isActive ? 'border-border bg-card' : 'border-dashed border-border bg-muted/20 opacity-60'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="rounded bg-muted px-2 py-0.5 font-mono font-medium text-muted-foreground">
                          R-{String(idx + 1).padStart(3, '0')}
                        </span>
                        <span className="text-muted-foreground">peso {rule.weight.toFixed(2)}</span>
                        {!rule.isActive && <span className="text-muted-foreground italic">· deshabilitada</span>}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="rounded bg-[#1B3A5C] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">SI</span>
                        <span className="text-foreground">{renderAntecedent(rule.antecedents, factors)}</span>
                        <ArrowRight className="size-4 text-muted-foreground" />
                        <span className="rounded bg-[#E8A838] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">ENTONCES</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${colors.bg} ${colors.fg}`}>
                          {rule.consequent.linguisticValue}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-xs"
                        onClick={() => toggleActive(rule)}
                        title={rule.isActive ? 'Deshabilitar regla' : 'Habilitar regla'}
                      >
                        {rule.isActive ? <Power className="size-3.5" /> : <PowerOff className="size-3.5 text-muted-foreground" />}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        onClick={() => deleteRule(rule.id)}
                        title="Eliminar regla"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {newRule && (
            <div className="rounded-lg border-2 border-[#E8A838]/40 bg-[#FEF7E6]/40 dark:bg-[#E8A838]/5 p-4 space-y-4">
              <div className="flex items-center gap-2">
                <Plus className="size-4 text-[#E8A838]" />
                <p className="text-sm font-semibold text-[#1B3A5C] dark:text-[#E8A838]">Nueva regla</p>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Antecedente (condición)</p>
                <RuleNodeEditor
                  node={newRule.antecedent}
                  factors={factors.filter((f) => f.componentId === selectedComponent)}
                  onChange={(node) => setNewRule((r) => r ? { ...r, antecedent: node } : r)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Consecuente</label>
                  <Select
                    value={newRule.consequent}
                    onValueChange={(v) => setNewRule((r) => r ? { ...r, consequent: v } : r)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Nivel…" />
                    </SelectTrigger>
                    <SelectContent>
                      {LINGUISTIC.map((lv) => <SelectItem key={lv} value={lv}>{lv}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Peso (0–1)</label>
                  <Input
                    type="number"
                    min={0}
                    max={1}
                    step={0.1}
                    value={newRule.weight}
                    onChange={(e) => setNewRule((r) => r ? { ...r, weight: Number(e.target.value) } : r)}
                    className="text-sm font-mono"
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-2 border-t border-[#E8A838]/20">
                <Button size="sm" className="bg-[#1B3A5C] text-white hover:bg-[#15304d]" onClick={saveNewRule} disabled={saving}>
                  {saving ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Save className="mr-1 size-3.5" />}
                  Guardar regla
                </Button>
                <Button size="sm" variant="outline" onClick={() => setNewRule(null)}>Cancelar</Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── Engine Config Tab ────────────────────────────────────────────────────────

const CONFIG_GROUPS: Array<{ label: string; key: 'tNorm' | 'tConorm' | 'defuzzMethod' | 'aggregationOperator'; opts: readonly string[]; desc: string }> = [
  { label: 'T-Norm', key: 'tNorm', opts: T_NORMS, desc: 'Operador AND difuso. Combina antecedentes con "Y".' },
  { label: 'T-Conorma', key: 'tConorm', opts: T_CONORMS, desc: 'Operador OR difuso. Combina antecedentes con "O".' },
  { label: 'Defuzzificación', key: 'defuzzMethod', opts: DEFUZZ_METHODS, desc: 'Convierte la salida difusa en un número crisp [0–1].' },
  { label: 'Agregación', key: 'aggregationOperator', opts: AGG_OPS, desc: 'Combina los scores de los factores hijos para producir el score del componente.' },
];

function EngineConfigTab({ components }: { components: CosoComponent[] }) {
  const [selectedComponent, setSelectedComponent] = useState('');
  const [config, setConfig] = useState<Partial<EngineConfig>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);

  const loadConfig = async (cid: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<EngineConfig | null>>(`/expert-admin/config/component/${cid}`);
      setConfig(data.data ?? { tNorm: 'min', tConorm: 'max', defuzzMethod: 'centroid', aggregationOperator: 'owa' });
    } catch { setError('Error al cargar la configuración.'); }
    finally { setLoading(false); }
  };

  const save = async () => {
    if (!selectedComponent) return;
    setSaving(true);
    setError(null);
    setSavedOk(false);
    try {
      await api.put('/expert-admin/config', { componentId: selectedComponent, ...config });
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
    } catch { setError('Error al guardar la configuración.'); }
    finally { setSaving(false); }
  };

  const isDefault = config.tNorm === 'min' && config.tConorm === 'max' && config.defuzzMethod === 'centroid' && config.aggregationOperator === 'owa';

  return (
    <div className="space-y-5">
      <InfoBanner icon={Settings} title="¿Qué hace esta configuración?">
        Define los <strong>operadores matemáticos</strong> que usa el motor Mamdani para evaluar las reglas de un componente.
        La configuración por defecto (min · max · centroid · owa) es la más común y produce resultados balanceados.
        Cámbiala solo si necesitas comportamiento más estricto o más permisivo.
      </InfoBanner>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Componente COSO II</label>
        <Select
          value={selectedComponent}
          onValueChange={(v) => { setSelectedComponent(v); if (v) void loadConfig(v); }}
        >
          <SelectTrigger>
            <SelectValue
              placeholder="Selecciona un componente…"
              displayMap={(v) => components.find((c) => c.id === v)?.name ?? ''}
            />
          </SelectTrigger>
          <SelectContent>
            {components.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {error && <ErrorMessage message={error} />}

      {!selectedComponent && !loading && (
        <EmptyState
          icon={Settings}
          title="Selecciona un componente"
          description="Cada componente COSO II tiene su propia configuración del motor difuso. Esto te permite usar operadores distintos según la sensibilidad de cada área de control."
        />
      )}

      {loading && <div className="flex justify-center py-8"><LoadingSpinner size="md" /></div>}

      {selectedComponent && !loading && (
        <div className="space-y-4">
          {isDefault && (
            <div className="rounded-md border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
              ✓ Configuración estándar Mamdani — recomendada para la mayoría de casos.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {CONFIG_GROUPS.map((g) => {
              const currentValue = (config as Record<string, string>)[g.key] ?? '';
              const info = OPERATOR_INFO[currentValue];
              return (
                <div key={g.key} className="rounded-lg border border-border bg-card p-4 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{g.label}</p>
                      <p className="text-xs text-muted-foreground">{g.desc}</p>
                    </div>
                  </div>
                  <Select
                    value={currentValue}
                    onValueChange={(v) => setConfig((c) => ({ ...c, [g.key]: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder="Operador…"
                        displayMap={(v) => OPERATOR_INFO[v]?.label ?? v}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {(g.opts as readonly string[]).map((o) => (
                        <SelectItem key={o} value={o}>
                          <span className="font-medium">{OPERATOR_INFO[o]?.label ?? o}</span>
                          <span className="ml-2 text-xs text-muted-foreground">{o}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {info && (
                    <p className="rounded bg-muted/40 px-2 py-1.5 text-[11px] text-muted-foreground italic">
                      <Info className="inline size-3 mr-1 -mt-0.5" />
                      {info.desc}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
            <div className="text-xs text-muted-foreground">
              Los cambios se aplican a futuros diagnósticos. Los diagnósticos previos no se recalculan automáticamente.
            </div>
            <div className="flex items-center gap-3">
              {savedOk && (
                <span className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="size-3.5" />
                  Configuración guardada
                </span>
              )}
              <Button className="bg-[#1B3A5C] text-white hover:bg-[#15304d]" onClick={save} disabled={saving}>
                {saving ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Save className="mr-1.5 size-4" />}
                Guardar configuración
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ExpertConfigPage() {
  const [components, setComponents] = useState<CosoComponent[]>([]);
  const [factors, setFactors] = useState<Factor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'factor-mfs' | 'rules' | 'config'>('factor-mfs');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: tData } = await api.get<ApiResponse<Array<{ id: string; formCode: string; name: string }>>>('/questionnaires/templates');
      const templates = tData.data ?? [];
      if (templates.length === 0) { setLoading(false); return; }

      type FactorNode = { id: string; name: string; code?: string | null; children?: FactorNode[] };
      type DetailData = { components: Array<{ id: string; name: string; orderIndex: number; factors: FactorNode[] }> };

      // Cargar TODOS los templates en paralelo. Cada template COSO contiene sus
      // componentes y factores.
      const details = await Promise.all(
        templates.map((t) => api.get<ApiResponse<DetailData>>(`/questionnaires/templates/${t.formCode}`).then((r) => r.data.data)),
      );

      const allComponents: CosoComponent[] = [];
      const allFactors: Factor[] = [];
      function flatten(nodes: FactorNode[], compId: string) {
        for (const f of nodes) {
          allFactors.push({ id: f.id, name: f.name, code: f.code, componentId: compId });
          if (f.children?.length) flatten(f.children, compId);
        }
      }
      for (const detail of details) {
        if (!detail?.components) continue;
        for (const c of detail.components) {
          allComponents.push({ id: c.id, name: c.name, orderIndex: c.orderIndex });
          flatten(c.factors ?? [], c.id);
        }
      }
      setComponents(allComponents.sort((a, b) => a.orderIndex - b.orderIndex));
      setFactors(allFactors);
    } catch {
      setError('Error al cargar la configuración del motor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <div className="flex items-center justify-center py-12"><LoadingSpinner size="lg" /></div>;
  if (error) return <div className="p-6"><ErrorMessage message={error} /></div>;

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-border pb-5">
        <div className="flex items-start gap-4">
          <div className="flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#1B3A5C] to-[#0F2440] shrink-0">
            <Brain className="size-6 text-[#E8A838]" />
          </div>
          <div className="flex-1">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#E8A838]">Motor experto · Lógica difusa Mamdani</p>
            <h1 className="text-2xl font-bold text-foreground">Configuración del Motor</h1>
            <p className="mt-1 text-sm text-muted-foreground leading-relaxed max-w-3xl">
              El motor experto convierte los puntajes numéricos de las respuestas (0–5 por pregunta) en clasificaciones
              lingüísticas (<strong>Deficiente · Aceptable · Satisfactorio</strong>) por componente COSO II usando inferencia difusa.
              Aquí defines cómo el motor interpreta los números y compone los resultados.
            </p>
          </div>
        </div>

        {/* Pipeline visual */}
        <div className="flex flex-col md:flex-row md:items-stretch gap-2 mt-2">
          <button
            type="button"
            onClick={() => setActiveTab('factor-mfs')}
            className="flex-1 text-left"
          >
            <PipelineStep index={1} icon={Sliders} title="Funciones de pertenencia" desc="Define qué significa Deficiente/Aceptable/Satisfactorio para cada factor." active={activeTab === 'factor-mfs'} />
          </button>
          <ChevronRight className="hidden md:block self-center size-5 shrink-0 text-muted-foreground" />
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className="flex-1 text-left"
          >
            <PipelineStep index={2} icon={Network} title="Reglas de inferencia" desc="Compone reglas IF-THEN sobre los factores de cada componente." active={activeTab === 'rules'} />
          </button>
          <ChevronRight className="hidden md:block self-center size-5 shrink-0 text-muted-foreground" />
          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className="flex-1 text-left"
          >
            <PipelineStep index={3} icon={Settings} title="Motor Mamdani" desc="Elige operadores (AND/OR/defuzz/agregación) por componente." active={activeTab === 'config'} />
          </button>
        </div>
      </div>

      {/* Stats globales */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Componentes</p>
          <p className="text-2xl font-bold text-foreground">{components.length}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Factores</p>
          <p className="text-2xl font-bold text-foreground">{factors.length}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Niveles</p>
          <p className="text-2xl font-bold text-foreground">3</p>
          <p className="text-[10px] text-muted-foreground">Def · Acc · Sat</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Motor</p>
          <p className="text-sm font-bold text-foreground mt-0.5">Mamdani</p>
          <p className="text-[10px] text-muted-foreground">Inferencia difusa</p>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
        <TabsList className="grid w-full grid-cols-3 h-auto">
          <TabsTrigger value="factor-mfs" className="flex flex-col items-start gap-0.5 py-3 px-4 data-[state=active]:bg-[#1B3A5C] data-[state=active]:text-white">
            <div className="flex items-center gap-2">
              <Sliders className="size-4" />
              <span className="font-semibold">MFs de Factores</span>
            </div>
            <span className="text-[11px] opacity-80 font-normal">Define los conceptos difusos</span>
          </TabsTrigger>
          <TabsTrigger value="rules" className="flex flex-col items-start gap-0.5 py-3 px-4 data-[state=active]:bg-[#1B3A5C] data-[state=active]:text-white">
            <div className="flex items-center gap-2">
              <Network className="size-4" />
              <span className="font-semibold">Reglas Fuzzy</span>
            </div>
            <span className="text-[11px] opacity-80 font-normal">Lógica IF-THEN por componente</span>
          </TabsTrigger>
          <TabsTrigger value="config" className="flex flex-col items-start gap-0.5 py-3 px-4 data-[state=active]:bg-[#1B3A5C] data-[state=active]:text-white">
            <div className="flex items-center gap-2">
              <Settings className="size-4" />
              <span className="font-semibold">Motor Mamdani</span>
            </div>
            <span className="text-[11px] opacity-80 font-normal">Operadores y defuzz</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="factor-mfs" className="mt-4">
          <Card>
            <CardContent className="pt-6">
              <FactorMFsTab factors={factors} components={components} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="rules" className="mt-4">
          <Card>
            <CardContent className="pt-6">
              <RulesTab components={components} factors={factors} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="config" className="mt-4">
          <Card>
            <CardContent className="pt-6">
              <EngineConfigTab components={components} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
