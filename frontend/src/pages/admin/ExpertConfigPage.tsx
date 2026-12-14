import { MFVisualizer } from '@components/expert/MFVisualizer';
import type { RuleNode } from '@components/expert/RuleNodeEditor';
import { RuleNodeEditor } from '@components/expert/RuleNodeEditor';
import {
  apiErrorMessage,
  nivelLabel,
  renderAntecedent,
  type SymbolicVarId,
  validateRuleNode,
} from '@components/expert/ruleVariables';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { Card, CardContent } from '@components/ui/card';
import { Input } from '@components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@components/ui/tabs';
import { api } from '@lib/api';
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  Globe,
  Info,
  Lightbulb,
  Loader2,
  MessageSquareText,
  Network,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Save,
  Settings,
  Sliders,
  type Sparkles,
  Target,
  Trash2,
  Workflow,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { ApiResponse } from '../../types/index.js';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CosoComponent {
  id: string;
  name: string;
  orderIndex: number;
  templateName?: string;
  escala?: string | null;
}

interface Factor {
  id: string;
  name: string;
  code?: string | null;
  componentId: string;
}

interface MFConfig {
  id: string;
  name: string;
  type: string;
  parameters: number[];
}

type RuleScope = 'COMPONENTE' | 'PCI';

interface FuzzyRule {
  id: string;
  /** null = regla genérica de la base de conocimiento (aplica a todo componente) */
  componentId: string | null;
  code: string | null;
  source: string | null;
  scope: RuleScope | string;
  antecedents: RuleNode;
  consequent: { linguisticValue: string };
  weight: number;
  isActive: boolean;
  adminOverride?: boolean;
}

interface EngineConfig {
  id: string;
  componentId: string;
  tNorm: string;
  tConorm: string;
  defuzzMethod: string;
  cgrBinaryThreshold?: number;
}

type RecScope = 'component' | 'factor' | 'global';

interface RecRule {
  id: string;
  name: string;
  scope: RecScope | string;
  scopeId: string | null;
  antecedents: RuleNode;
  templateEs: string;
  severity: 'critical' | 'warning' | 'info' | string;
  minMu: number;
  source: string | null;
  isActive: boolean;
}

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'destructive' | 'default';
  action: () => Promise<void>;
}

const MF_TYPES = ['triangular', 'trapezoidal', 'gaussian', 'bell', 'singleton'] as const;
const LINGUISTIC = ['Deficiente', 'Aceptable', 'Satisfactorio'] as const;
const LINGUISTIC_COLORS: Record<string, { bg: string; fg: string; ring: string }> = {
  Deficiente: {
    bg: 'bg-red-50 dark:bg-red-950/30',
    fg: 'text-red-700 dark:text-red-300',
    ring: 'ring-red-200 dark:ring-red-900',
  },
  Aceptable: {
    bg: 'bg-amber-50 dark:bg-amber-950/30',
    fg: 'text-amber-700 dark:text-amber-300',
    ring: 'ring-amber-200 dark:ring-amber-900',
  },
  Satisfactorio: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/30',
    fg: 'text-emerald-700 dark:text-emerald-300',
    ring: 'ring-emerald-200 dark:ring-emerald-900',
  },
};

const T_NORMS = ['min', 'product', 'lukasiewicz'] as const;
const T_CONORMS = ['max', 'bounded_sum', 'algebraic_sum'] as const;
const DEFUZZ_METHODS = ['centroid', 'mom', 'som', 'lom', 'bisector', 'weighted_avg'] as const;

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
};

const SEVERITY_LABEL: Record<string, string> = {
  critical: 'Crítica',
  warning: 'Advertencia',
  info: 'Informativa',
};
const SEVERITY_CLS: Record<string, string> = {
  critical: 'bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300',
  warning: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  info: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

// ─── Reusable UI bits ─────────────────────────────────────────────────────────

function InfoBanner({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Info;
  title: string;
  children: React.ReactNode;
}) {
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
  icon: Icon,
  title,
  description,
  hint,
}: {
  icon: typeof Sparkles;
  title: string;
  description: string;
  hint?: string;
}) {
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

function Badge({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${className}`}
    >
      {children}
    </span>
  );
}

function ComponentPicker({
  components,
  value,
  onChange,
}: {
  components: CosoComponent[];
  value: string;
  onChange: (v: string) => void;
}) {
  const fieldId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={`${fieldId}-component`}
        className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
      >
        Componente
      </label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={`${fieldId}-component`}>
          <SelectValue
            placeholder="Selecciona un componente…"
            displayMap={(v) => components.find((c) => c.id === v)?.name ?? ''}
          />
        </SelectTrigger>
        <SelectContent>
          {components.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
              {c.templateName && (
                <span className="ml-2 text-xs text-muted-foreground">{c.templateName}</span>
              )}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// ─── Funciones de pertenencia (factor y salida) ──────────────────────────────

// Defaults = base de conocimiento G/CE-018 (Tabla Nº 4, p. 52): trapecios con cruce μ=0.5 en 0.34 y 0.67
const DEFAULT_PARAMS = (name: (typeof LINGUISTIC)[number]): number[] =>
  name === 'Deficiente'
    ? [0, 0, 0.24, 0.44]
    : name === 'Aceptable'
      ? [0.24, 0.44, 0.57, 0.77]
      : [0.57, 0.77, 1, 1];

const PARAM_LABELS: Record<string, string[]> = {
  triangular: ['a (inicio)', 'b (pico)', 'c (fin)'],
  trapezoidal: ['a (inicio)', 'b (pico 1)', 'c (pico 2)', 'd (fin)'],
  gaussian: ['centro', 'σ (ancho)'],
  bell: ['a (ancho)', 'b (pendiente)', 'c (centro)'],
  singleton: ['valor'],
};

/** Mismas reglas que el backend (superRefine en expert-admin.dto.ts). */
function validateMF(type: string, p: number[]): string | null {
  const n = PARAM_LABELS[type]?.length ?? 0;
  if (p.length !== n) return `La función ${type} requiere ${n} parámetro(s).`;
  if (p.some((x) => !Number.isFinite(x) || x < 0 || x > 1))
    return 'Todos los parámetros deben estar en [0, 1].';
  if (
    (type === 'triangular' || type === 'trapezoidal') &&
    p.some((x, i) => i > 0 && p[i - 1]! > x)
  ) {
    return type === 'triangular' ? 'Debe cumplirse a ≤ b ≤ c.' : 'Debe cumplirse a ≤ b ≤ c ≤ d.';
  }
  if (type === 'gaussian' && p[1]! <= 0) return 'σ debe ser mayor que 0.';
  if (type === 'bell' && (p[0]! <= 0 || p[1]! <= 0))
    return 'Ancho y pendiente deben ser mayores que 0.';
  return null;
}

function MFEditor({
  name,
  existing,
  saving,
  onSave,
}: {
  name: (typeof LINGUISTIC)[number];
  existing: MFConfig | undefined;
  saving: boolean;
  onSave: (mf: { name: string; type: string; parameters: number[] }) => void;
}) {
  const fieldId = useId();
  const [type, setType] = useState<string>(existing?.type ?? 'trapezoidal');
  const [params, setParams] = useState<number[]>(existing?.parameters ?? DEFAULT_PARAMS(name));

  useEffect(() => {
    setType(existing?.type ?? 'trapezoidal');
    setParams(existing?.parameters ?? DEFAULT_PARAMS(name));
  }, [existing, name]);

  const colors = LINGUISTIC_COLORS[name]!;
  const paramLabels = PARAM_LABELS[type] ?? params.map((_, i) => `p${i + 1}`);
  const isCustom = existing !== undefined;
  const invalid = validateMF(type, params);

  return (
    <div
      className={`rounded-lg border p-4 ${colors.bg} ${isCustom ? `ring-1 ${colors.ring}` : ''}`}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span
            className={`size-2 rounded-full ${name === 'Deficiente' ? 'bg-red-500' : name === 'Aceptable' ? 'bg-amber-500' : 'bg-emerald-500'}`}
          />
          <p className={`text-sm font-semibold ${colors.fg}`}>{nivelLabel(name)}</p>
          <span className="text-[10px] font-mono text-muted-foreground">{name}</span>
          {isCustom && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-3" />
              en BD
            </span>
          )}
        </div>
        <Button
          size="sm"
          className="h-8 bg-[#1B3A5C] text-white hover:bg-[#15304d]"
          disabled={saving || invalid !== null}
          onClick={() => onSave({ name, type, parameters: params })}
        >
          {saving ? (
            <Loader2 className="mr-1 size-3.5 animate-spin" />
          ) : (
            <Save className="mr-1 size-3.5" />
          )}
          Guardar
        </Button>
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label
            htmlFor={`${fieldId}-mf-type`}
            className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider"
          >
            Tipo de función
          </label>
          <div className="w-full max-w-xs">
            <Select
              value={type}
              onValueChange={(v) => {
                setType(v);
                const labels = PARAM_LABELS[v] ?? [];
                setParams((prev) => labels.map((_, i) => prev[i] ?? 0));
              }}
            >
              <SelectTrigger id={`${fieldId}-mf-type`} className="h-9">
                <SelectValue placeholder="Tipo…" />
              </SelectTrigger>
              <SelectContent>
                {MF_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {paramLabels.map((lbl, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: El índice es la identidad posicional del elemento (celda/posición fija)
            <div key={i} className="flex flex-col gap-1">
              <label
                htmlFor={`${fieldId}-param-${i}`}
                className="text-[11px] font-medium text-muted-foreground"
              >
                {lbl}
              </label>
              <Input
                id={`${fieldId}-param-${i}`}
                type="number"
                step={0.01}
                min={0}
                max={1}
                value={params[i] ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setParams((prev) => prev.map((p, j) => (j === i ? v : p)));
                }}
                className="h-8 text-sm font-mono"
              />
            </div>
          ))}
        </div>
        {invalid && <p className="text-xs text-red-600 dark:text-red-400">{invalid}</p>}
      </div>
    </div>
  );
}

function MFSetPanel({
  title,
  subtitle,
  mfs,
  savingName,
  onSave,
}: {
  title: string;
  subtitle: string;
  mfs: MFConfig[];
  savingName: string | null;
  onSave: (mf: { name: string; type: string; parameters: number[] }) => void;
}) {
  const mfsForViz = LINGUISTIC.map((name) => {
    const found = mfs.find((m) => m.name === name);
    return found
      ? { name, type: found.type, params: found.parameters }
      : { name, type: 'trapezoidal', params: DEFAULT_PARAMS(name) };
  });
  const customCount = mfs.filter((m) =>
    LINGUISTIC.includes(m.name as (typeof LINGUISTIC)[number]),
  ).length;
  return (
    <>
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {title}
            </p>
            <p className="text-sm text-muted-foreground/80">{subtitle}</p>
          </div>
          <span className="text-xs text-muted-foreground">
            {customCount > 0 ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                {customCount}/3 en BD
              </span>
            ) : (
              'Usando Tabla Nº 4 (default)'
            )}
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
            saving={savingName === name}
            onSave={onSave}
          />
        ))}
      </div>
    </>
  );
}

function FactorMFsTab({ factors, components }: { factors: Factor[]; components: CosoComponent[] }) {
  const fieldId = useId();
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
      const { data } = await api.get<ApiResponse<MFConfig[]>>(
        `/expert-admin/mfs/factor/${factorId}`,
      );
      if (data.success && data.data) setMfs(data.data);
    } catch (e) {
      setError(apiErrorMessage(e, 'Error al cargar las funciones de pertenencia.'));
    } finally {
      setLoading(false);
    }
  };

  const handleFactorChange = (fid: string) => {
    setSelectedFactor(fid);
    if (fid) void loadMFs(fid);
    else setMfs([]);
  };

  const saveMF = async (mf: { name: string; type: string; parameters: number[] }) => {
    setSaving(mf.name);
    setError(null);
    try {
      await api.put('/expert-admin/mfs/factor', { factorId: selectedFactor, ...mf });
      await loadMFs(selectedFactor);
    } catch (e) {
      setError(apiErrorMessage(e, 'Error al guardar la función. Verifica los parámetros.'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-5">
      <InfoBanner icon={Sliders} title="Fuzzificación del CPO de cada factor">
        El CPO de cada factor (0–1, G/CE-018 §5.16.2 j-k) se interpreta con tres funciones de
        pertenencia equivalentes a los niveles de la <strong>Tabla Nº 4</strong>: Ineficaz · Eficaz
        con salvedades · Eficaz (cortes 0.34 y 0.67). Una MF guardada aquí cuenta como{' '}
        <strong>ajuste del ADMIN</strong>: la sincronización de la base de conocimiento no la
        sobrescribe.
      </InfoBanner>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`${fieldId}-factor`}
          className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
        >
          Factor a configurar
        </label>
        <Select value={selectedFactor} onValueChange={handleFactorChange}>
          <SelectTrigger id={`${fieldId}-factor`}>
            <SelectValue
              placeholder="Selecciona un factor…"
              displayMap={(v) => {
                const f = factors.find((ff) => ff.id === v);
                if (!f) return '';
                return (
                  <>
                    {f.code ? (
                      <span className="font-mono text-muted-foreground mr-2">{f.code}</span>
                    ) : null}
                    {f.name}
                  </>
                );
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
                      {f.code ? (
                        <span className="font-mono text-muted-foreground mr-2">{f.code}</span>
                      ) : null}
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
          description="Verás las tres funciones de pertenencia (Ineficaz, Eficaz con salvedades, Eficaz) y podrás ajustar sus parámetros."
        />
      )}

      {loading && (
        <div className="flex justify-center py-8">
          <LoadingSpinner size="md" />
        </div>
      )}

      {selectedFactor && !loading && (
        <MFSetPanel
          title="Vista previa"
          subtitle="Cómo el motor interpreta el CPO [0–1] de este factor"
          mfs={mfs}
          savingName={saving}
          onSave={saveMF}
        />
      )}
    </div>
  );
}

function OutputMFsTab({ components }: { components: CosoComponent[] }) {
  const [selected, setSelected] = useState('');
  const [mfs, setMfs] = useState<MFConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async (cid: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<MFConfig[]>>(
        `/expert-admin/output-mfs/component/${cid}`,
      );
      setMfs(data.data ?? []);
    } catch (e) {
      setError(apiErrorMessage(e, 'Error al cargar las MFs de salida.'));
    } finally {
      setLoading(false);
    }
  };

  const save = async (mf: { name: string; type: string; parameters: number[] }) => {
    setSaving(mf.name);
    setError(null);
    try {
      await api.put('/expert-admin/output-mfs/component', { componentId: selected, ...mf });
      await load(selected);
    } catch (e) {
      setError(apiErrorMessage(e, 'Error al guardar la MF de salida.'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-5">
      <InfoBanner icon={Target} title="Funciones de pertenencia de salida (defuzzificación)">
        Definen el universo de salida de la inferencia Mamdani de cada componente: los consecuentes
        de las reglas recortan estas funciones y el método de defuzzificación produce el valor{' '}
        <em>crisp</em>. El nivel informado se toma por máxima pertenencia, por lo que coincide con
        la Tabla Nº 4 mientras se mantengan los cortes 0.34 / 0.67.
      </InfoBanner>
      <ComponentPicker
        components={components}
        value={selected}
        onChange={(v) => {
          setSelected(v);
          if (v) void load(v);
        }}
      />
      {error && <ErrorMessage message={error} />}
      {!selected && !loading && (
        <EmptyState
          icon={Target}
          title="Selecciona un componente"
          description="Cada componente tiene su conjunto de MFs de salida (por defecto, la Tabla Nº 4)."
        />
      )}
      {loading && (
        <div className="flex justify-center py-8">
          <LoadingSpinner size="md" />
        </div>
      )}
      {selected && !loading && (
        <MFSetPanel
          title="MFs de salida"
          subtitle="Universo de salida de la inferencia del componente"
          mfs={mfs}
          savingName={saving}
          onSave={save}
        />
      )}
    </div>
  );
}

// ─── Reglas de inferencia ─────────────────────────────────────────────────────

type RuleAmbito = 'COMPONENTE' | 'GENERICA' | 'PCI';

const AMBITO_VARS: Record<RuleAmbito, readonly SymbolicVarId[]> = {
  COMPONENTE: ['SELF', 'AMBIENTE_CONTROL'],
  GENERICA: ['SELF', 'AMBIENTE_CONTROL'],
  PCI: ['PCI', 'ALGUN_COMPONENTE', 'AMBIENTE_CONTROL'],
};

interface RuleDraft {
  id?: string;
  ambito: RuleAmbito;
  antecedent: RuleNode;
  consequent: string;
  weight: number;
  source: string;
}

function RuleForm({
  draft,
  factors,
  saving,
  isEdit,
  allowAmbito,
  onChange,
  onSave,
  onCancel,
}: {
  draft: RuleDraft;
  factors: Factor[];
  saving: boolean;
  isEdit: boolean;
  allowAmbito: boolean;
  onChange: (d: RuleDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const fieldId = useId();
  const invalid =
    validateRuleNode(draft.antecedent) ??
    (draft.weight < 0 || draft.weight > 1 ? 'El peso debe estar en [0, 1].' : null);
  return (
    <div className="rounded-lg border-2 border-[#E8A838]/40 bg-[#FEF7E6]/40 dark:bg-[#E8A838]/5 p-4 space-y-4">
      <div className="flex items-center gap-2">
        {isEdit ? (
          <Pencil className="size-4 text-[#E8A838]" />
        ) : (
          <Plus className="size-4 text-[#E8A838]" />
        )}
        <p className="text-sm font-semibold text-[#1B3A5C] dark:text-[#E8A838]">
          {isEdit ? 'Editar regla' : 'Nueva regla'}
        </p>
      </div>
      {allowAmbito && (
        <div className="flex flex-col gap-1 max-w-sm">
          <label
            htmlFor={`${fieldId}-ambito`}
            className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
          >
            Ámbito
          </label>
          <Select
            value={draft.ambito}
            onValueChange={(v) =>
              onChange({
                ...draft,
                ambito: v as RuleAmbito,
                antecedent: { type: 'TERM', factorId: '', linguisticValue: 'Deficiente' },
              })
            }
          >
            <SelectTrigger id={`${fieldId}-ambito`}>
              <SelectValue
                placeholder="Ámbito…"
                displayMap={(v) =>
                  (
                    ({
                      COMPONENTE: 'Solo este componente',
                      GENERICA: 'Genérica (todos los componentes)',
                      PCI: 'Agregado / PCI',
                    }) as Record<string, string>
                  )[v] ?? v
                }
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="COMPONENTE">Solo este componente</SelectItem>
              <SelectItem value="GENERICA">
                Genérica (todos los componentes) — efecto global
              </SelectItem>
              <SelectItem value="PCI">Agregado / PCI — efecto global</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          Antecedente (SI …)
        </p>
        <RuleNodeEditor
          node={draft.antecedent}
          factors={draft.ambito === 'COMPONENTE' ? factors : []}
          symbolicVars={AMBITO_VARS[draft.ambito]}
          onChange={(node) => onChange({ ...draft, antecedent: node })}
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="flex flex-col gap-1">
          <label
            htmlFor={`${fieldId}-consequent`}
            className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
          >
            Consecuente (ENTONCES)
          </label>
          <Select
            value={draft.consequent}
            onValueChange={(v) => onChange({ ...draft, consequent: v })}
          >
            <SelectTrigger id={`${fieldId}-consequent`}>
              <SelectValue placeholder="Nivel…" displayMap={nivelLabel} />
            </SelectTrigger>
            <SelectContent>
              {LINGUISTIC.map((lv) => (
                <SelectItem key={lv} value={lv}>
                  {nivelLabel(lv)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <label
            htmlFor={`${fieldId}-weight`}
            className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
          >
            Peso (0–1)
          </label>
          <Input
            id={`${fieldId}-weight`}
            type="number"
            min={0}
            max={1}
            step={0.1}
            value={draft.weight}
            onChange={(e) => onChange({ ...draft, weight: Number(e.target.value) })}
            className="text-sm font-mono"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label
            htmlFor={`${fieldId}-source`}
            className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
          >
            Fuente / justificación
          </label>
          <Input
            id={`${fieldId}-source`}
            value={draft.source}
            placeholder="Ej. G/CE-018 v2, p. 53"
            onChange={(e) => onChange({ ...draft, source: e.target.value })}
            className="text-sm"
          />
        </div>
      </div>
      {invalid && <p className="text-xs text-red-600 dark:text-red-400">{invalid}</p>}
      <div className="flex gap-2 pt-2 border-t border-[#E8A838]/20">
        <Button
          size="sm"
          className="bg-[#1B3A5C] text-white hover:bg-[#15304d]"
          onClick={onSave}
          disabled={saving || invalid !== null}
        >
          {saving ? (
            <Loader2 className="mr-1 size-3.5 animate-spin" />
          ) : (
            <Save className="mr-1 size-3.5" />
          )}
          Guardar regla
        </Button>
        <Button size="sm" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

function RuleCard({
  rule,
  factors,
  onToggle,
  onEdit,
  onDelete,
}: {
  rule: FuzzyRule;
  factors: Factor[];
  onToggle: () => void;
  onEdit: () => void;
  onDelete?: () => void;
}) {
  const colors = LINGUISTIC_COLORS[rule.consequent.linguisticValue] ?? LINGUISTIC_COLORS.Aceptable!;
  const generica = rule.componentId === null;
  return (
    <div
      className={`rounded-lg border p-4 transition-opacity ${rule.isActive ? 'border-border bg-card' : 'border-dashed border-border bg-muted/20 opacity-70'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded bg-muted px-2 py-0.5 font-mono font-medium text-foreground">
              {rule.code ?? `manual ${rule.id.slice(0, 8)}`}
            </span>
            <Badge
              className={
                rule.scope === 'PCI'
                  ? 'bg-[#1B3A5C] text-white'
                  : 'bg-[#1B3A5C]/10 text-[#1B3A5C] dark:text-[#E8A838]'
              }
            >
              {rule.scope === 'PCI' ? 'Alcance PCI' : 'Alcance componente'}
            </Badge>
            {generica && rule.code && (
              <Badge className="bg-[#E8A838]/20 text-[#9A6B12] dark:text-[#E8A838]">
                <BookOpen className="size-3" />
                Genérica G/CE-018
              </Badge>
            )}
            {generica && !rule.code && (
              <Badge className="bg-[#E8A838]/10 text-[#9A6B12] dark:text-[#E8A838]">
                <Globe className="size-3" />
                Genérica (manual)
              </Badge>
            )}
            {rule.adminOverride && (
              <Badge className="bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                Ajustada por ADMIN — la sincronización no la pisa
              </Badge>
            )}
            <span className="text-muted-foreground">peso {rule.weight.toFixed(2)}</span>
            {!rule.isActive && (
              <span className="text-muted-foreground italic">· deshabilitada</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded bg-[#1B3A5C] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              SI
            </span>
            <span className="text-foreground">{renderAntecedent(rule.antecedents, factors)}</span>
            <ArrowRight className="size-4 text-muted-foreground" />
            <span className="rounded bg-[#E8A838] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              ENTONCES
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${colors.bg} ${colors.fg}`}
            >
              {nivelLabel(rule.consequent.linguisticValue)}
            </span>
          </div>
          {rule.source && (
            <p className="text-xs text-muted-foreground">
              <BookOpen className="inline size-3 mr-1 -mt-0.5" />
              {rule.source}
            </p>
          )}
        </div>
        <div className="flex gap-1 shrink-0">
          <Button
            size="sm"
            variant="ghost"
            className="h-8 px-2"
            onClick={onEdit}
            title="Editar regla"
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 px-2"
            onClick={onToggle}
            title={rule.isActive ? 'Deshabilitar regla' : 'Habilitar regla'}
          >
            {rule.isActive ? (
              <Power className="size-3.5" />
            ) : (
              <PowerOff className="size-3.5 text-muted-foreground" />
            )}
          </Button>
          {onDelete ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
              onClick={onDelete}
              title="Eliminar regla"
            >
              <Trash2 className="size-3.5" />
            </Button>
          ) : (
            <span
              className="h-8 w-8"
              title="Regla de la base de conocimiento: no se elimina (los diagnósticos la citan); desactívela"
            />
          )}
        </div>
      </div>
    </div>
  );
}

const ruleToDraft = (r: FuzzyRule): RuleDraft => ({
  id: r.id,
  ambito: r.scope === 'PCI' ? 'PCI' : r.componentId === null ? 'GENERICA' : 'COMPONENTE',
  antecedent: r.antecedents,
  consequent: r.consequent.linguisticValue,
  weight: r.weight,
  source: r.source ?? '',
});

function RulesTab({ components, factors }: { components: CosoComponent[]; factors: Factor[] }) {
  const [selectedComponent, setSelectedComponent] = useState('');
  const [genericRules, setGenericRules] = useState<FuzzyRule[]>([]);
  const [rules, setRules] = useState<FuzzyRule[]>([]);
  const [loadingGeneric, setLoadingGeneric] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<RuleDraft | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const loadGeneric = useCallback(async () => {
    setLoadingGeneric(true);
    try {
      const { data } = await api.get<ApiResponse<FuzzyRule[]>>('/expert-admin/rules/generic');
      setGenericRules(data.data ?? []);
    } catch (e) {
      setError(apiErrorMessage(e, 'Error al cargar la base de conocimiento.'));
    } finally {
      setLoadingGeneric(false);
    }
  }, []);

  const loadRules = async (cid: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<FuzzyRule[]>>(
        `/expert-admin/rules/component/${cid}`,
      );
      setRules(data.data ?? []);
    } catch (e) {
      setError(apiErrorMessage(e, 'Error al cargar las reglas.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadGeneric();
  }, [loadGeneric]);

  const reloadAll = async () => {
    await loadGeneric();
    if (selectedComponent) await loadRules(selectedComponent);
  };

  const isGlobal = (r: { componentId: string | null; scope: string }) =>
    r.componentId === null || r.scope === 'PCI';

  const runOrConfirm = (
    global: boolean,
    c: Omit<ConfirmState, 'action'>,
    action: () => Promise<void>,
  ) => {
    if (global) setConfirm({ ...c, action });
    else void action();
  };

  const toggleActive = (rule: FuzzyRule) => {
    const doIt = async () => {
      setError(null);
      try {
        await api.put(`/expert-admin/rules/${rule.id}`, { isActive: !rule.isActive });
        await reloadAll();
      } catch (e) {
        setError(apiErrorMessage(e, 'Error al actualizar la regla.'));
      }
    };
    runOrConfirm(
      isGlobal(rule),
      {
        title: `${rule.isActive ? 'Desactivar' : 'Activar'} ${rule.code ?? 'regla genérica'}`,
        message: `Esta regla es global: el cambio afecta a TODOS los componentes y a todos los diagnósticos que se generen desde ahora.${rule.code ? ' Quedará marcada como ajustada por el ADMIN y la sincronización G/CE-018 no la revertirá.' : ''}`,
        confirmLabel: rule.isActive ? 'Desactivar' : 'Activar',
        variant: rule.isActive ? 'destructive' : 'default',
      },
      doIt,
    );
  };

  const deleteRule = (rule: FuzzyRule) => {
    setConfirm({
      title: 'Eliminar regla',
      message: `¿Eliminar esta regla manual?${isGlobal(rule) ? ' Es global: afecta a todos los componentes.' : ''} La acción no se puede deshacer.`,
      confirmLabel: 'Eliminar',
      action: async () => {
        setError(null);
        try {
          await api.delete(`/expert-admin/rules/${rule.id}`);
          await reloadAll();
        } catch (e) {
          setError(apiErrorMessage(e, 'Error al eliminar la regla.'));
        }
      },
    });
  };

  const saveDraft = () => {
    if (!draft) return;
    const d = draft;
    const doIt = async () => {
      setSaving(true);
      setError(null);
      try {
        const common = {
          antecedents: d.antecedent,
          consequent: { linguisticValue: d.consequent },
          weight: d.weight,
          ...(d.source.trim() ? { source: d.source.trim() } : {}),
        };
        if (d.id) {
          await api.put(`/expert-admin/rules/${d.id}`, common);
        } else {
          await api.post('/expert-admin/rules', {
            ...common,
            componentId: d.ambito === 'COMPONENTE' ? selectedComponent : null,
            scope: d.ambito === 'PCI' ? 'PCI' : 'COMPONENTE',
          });
        }
        setDraft(null);
        await reloadAll();
      } catch (e) {
        setError(apiErrorMessage(e, 'Error al guardar la regla. Revisa el antecedente.'));
      } finally {
        setSaving(false);
      }
    };
    const editingCoded = d.id ? genericRules.find((r) => r.id === d.id)?.code : null;
    runOrConfirm(
      d.ambito !== 'COMPONENTE',
      {
        title: d.id ? 'Guardar cambios en una regla global' : 'Crear regla global',
        message: `Esta regla ${d.ambito === 'PCI' ? 'infiere el nivel agregado (PCI / formulario)' : 'se aplica a TODOS los componentes'}: afectará a todos los diagnósticos que se generen desde ahora.${editingCoded ? ` ${editingCoded} quedará marcada como ajustada por el ADMIN y la sincronización G/CE-018 no la revertirá.` : ''}`,
        confirmLabel: 'Guardar',
        variant: 'default',
      },
      doIt,
    );
  };

  const kbRules = genericRules.filter((r) => r.code);
  const manualGeneric = genericRules.filter((r) => !r.code);
  const componentFactors = factors.filter((f) => f.componentId === selectedComponent);

  const renderList = (list: FuzzyRule[], fs: Factor[]) =>
    list.map((rule) => (
      <RuleCard
        key={rule.id}
        rule={rule}
        factors={fs}
        onToggle={() => toggleActive(rule)}
        onEdit={() => setDraft(ruleToDraft(rule))}
        onDelete={rule.code ? undefined : () => deleteRule(rule)}
      />
    ));

  const editingGlobal = draft?.id && genericRules.some((r) => r.id === draft.id);

  return (
    <div className="space-y-6">
      <InfoBanner icon={Network} title="Reglas de inferencia SI … ENTONCES">
        La base de conocimiento G/CE-018 aplica la <strong>Tabla Nº 4</strong> (p. 52) sobre el CPO
        de cada componente (GCE-T4-01..03) y del agregado/PCI (GCE-PCI-01..03). Las reglas genéricas
        se definen una sola vez y valen para todos los componentes. Las variables{' '}
        <em>CPO del componente</em>, <em>Ambiente de Control</em>, <em>PCI</em> y{' '}
        <em>Algún componente</em> se resuelven en el momento de la inferencia. Las reglas con código
        no se eliminan (los diagnósticos emitidos las citan): se desactivan.
      </InfoBanner>

      {error && <ErrorMessage message={error} />}

      {/* ── Base de conocimiento global ── */}
      <section className="space-y-3">
        <div className="flex items-center justify-between border-b border-border pb-2">
          <div className="flex items-center gap-2">
            <BookOpen className="size-4 text-[#1B3A5C] dark:text-[#E8A838]" />
            <h3 className="text-sm font-semibold text-foreground">
              Base de conocimiento G/CE-018 (global)
            </h3>
            <span className="text-xs text-muted-foreground">
              {kbRules.length} regla(s) · {kbRules.filter((r) => r.isActive).length} activas
            </span>
          </div>
          {!draft && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setDraft({
                  ambito: 'GENERICA',
                  antecedent: { type: 'TERM', factorId: 'SELF', linguisticValue: 'Deficiente' },
                  consequent: 'Deficiente',
                  weight: 1,
                  source: '',
                })
              }
            >
              <Plus className="mr-1 size-4" /> Regla global
            </Button>
          )}
        </div>
        {loadingGeneric ? (
          <div className="flex justify-center py-6">
            <LoadingSpinner size="md" />
          </div>
        ) : (
          <div className="space-y-2">
            {renderList(kbRules, [])}
            {manualGeneric.length > 0 && (
              <>
                <p className="pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Reglas globales agregadas por el ADMIN
                </p>
                {renderList(manualGeneric, [])}
              </>
            )}
          </div>
        )}
        {draft && (editingGlobal || (!draft.id && draft.ambito !== 'COMPONENTE')) && (
          <RuleForm
            draft={draft}
            factors={[]}
            saving={saving}
            isEdit={!!draft.id}
            allowAmbito={!draft.id}
            onChange={setDraft}
            onSave={saveDraft}
            onCancel={() => setDraft(null)}
          />
        )}
      </section>

      {/* ── Reglas propias de un componente ── */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 border-b border-border pb-2">
          <Network className="size-4 text-[#1B3A5C] dark:text-[#E8A838]" />
          <h3 className="text-sm font-semibold text-foreground">
            Reglas específicas de un componente
          </h3>
        </div>
        <ComponentPicker
          components={components}
          value={selectedComponent}
          onChange={(cid) => {
            setSelectedComponent(cid);
            setDraft(null);
            if (cid) void loadRules(cid);
            else setRules([]);
          }}
        />

        {loading && (
          <div className="flex justify-center py-8">
            <LoadingSpinner size="md" />
          </div>
        )}

        {selectedComponent && !loading && (
          <>
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                {rules.length} regla(s) específicas · además se aplican las{' '}
                {kbRules.filter((r) => r.isActive && r.scope !== 'PCI').length} reglas genéricas
                activas de alcance componente
              </p>
              {!draft && (
                <Button
                  size="sm"
                  className="bg-[#E8A838] text-white hover:bg-[#d4952a]"
                  onClick={() =>
                    setDraft({
                      ambito: 'COMPONENTE',
                      antecedent: { type: 'TERM', factorId: '', linguisticValue: 'Deficiente' },
                      consequent: 'Deficiente',
                      weight: 1,
                      source: '',
                    })
                  }
                >
                  <Plus className="mr-1 size-4" /> Nueva regla
                </Button>
              )}
            </div>
            {rules.length === 0 && (
              <EmptyState
                icon={Lightbulb}
                title="Sin reglas específicas"
                description="Este componente se clasifica con las reglas genéricas de la Tabla Nº 4. Agrega reglas específicas solo si un criterio documentado lo justifica (indica la fuente)."
              />
            )}
            <div className="space-y-2">{renderList(rules, componentFactors)}</div>
            {draft &&
              !editingGlobal &&
              (draft.id ? rules.some((r) => r.id === draft.id) : draft.ambito === 'COMPONENTE') && (
                <RuleForm
                  draft={draft}
                  factors={componentFactors}
                  saving={saving}
                  isEdit={!!draft.id}
                  allowAmbito={!draft.id}
                  onChange={setDraft}
                  onSave={saveDraft}
                  onCancel={() => setDraft(null)}
                />
              )}
          </>
        )}
      </section>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ''}
        message={confirm?.message ?? ''}
        confirmLabel={confirm?.confirmLabel}
        variant={confirm?.variant}
        onConfirm={async () => {
          const c = confirm;
          setConfirm(null);
          if (c) await c.action();
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

// ─── Reglas de recomendación ─────────────────────────────────────────────────

const REC_VARS: Record<RecScope, readonly SymbolicVarId[]> = {
  global: ['PCI', 'AMBIENTE_CONTROL'],
  component: ['SELF', 'AMBIENTE_CONTROL'],
  factor: ['SELF'],
};

interface RecDraft {
  id?: string;
  name: string;
  scope: RecScope;
  scopeId: string;
  antecedent: RuleNode;
  templateEs: string;
  severity: string;
  minMu: number;
  source: string;
}

const NONE = '__none__';

function RecRulesTab({ components, factors }: { components: CosoComponent[]; factors: Factor[] }) {
  const fieldId = useId();
  const [rules, setRules] = useState<RecRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<RecDraft | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<ApiResponse<RecRule[]>>('/expert-admin/rec-rules');
      setRules(data.data ?? []);
    } catch (e) {
      setError(apiErrorMessage(e, 'Error al cargar las reglas de recomendación.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const scopeTarget = (r: { scope: string; scopeId: string | null }) => {
    if (!r.scopeId)
      return r.scope === 'global'
        ? 'Agregado / PCI'
        : r.scope === 'component'
          ? 'Todos los componentes'
          : 'Todos los factores hoja';
    return (
      components.find((c) => c.id === r.scopeId)?.name ??
      factors.find((f) => f.id === r.scopeId)?.name ??
      r.scopeId.slice(0, 8)
    );
  };

  const toggle = (r: RecRule) =>
    setConfirm({
      title: `${r.isActive ? 'Desactivar' : 'Activar'} ${r.name}`,
      message:
        'Las reglas de recomendación son globales: el cambio afecta a todos los diagnósticos que se generen desde ahora.',
      confirmLabel: r.isActive ? 'Desactivar' : 'Activar',
      variant: r.isActive ? 'destructive' : 'default',
      action: async () => {
        setError(null);
        try {
          await api.put(`/expert-admin/rec-rules/${r.id}`, { isActive: !r.isActive });
          await load();
        } catch (e) {
          setError(apiErrorMessage(e, 'Error al actualizar la regla.'));
        }
      },
    });

  const remove = (r: RecRule) =>
    setConfirm({
      title: `Eliminar ${r.name}`,
      message: r.source
        ? 'La regla tiene fuente (base de conocimiento): se desactivará en lugar de borrarse, para conservar la trazabilidad de los diagnósticos emitidos.'
        : '¿Eliminar definitivamente esta regla manual?',
      confirmLabel: r.source ? 'Desactivar' : 'Eliminar',
      action: async () => {
        setError(null);
        try {
          const { data } = await api.delete<ApiResponse<{ soft: boolean }>>(
            `/expert-admin/rec-rules/${r.id}`,
          );
          setNotice(data.message ?? null);
          await load();
        } catch (e) {
          setError(apiErrorMessage(e, 'Error al eliminar la regla.'));
        }
      },
    });

  const save = () => {
    if (!draft) return;
    const d = draft;
    setConfirm({
      title: d.id ? `Guardar ${d.name}` : 'Crear regla de recomendación',
      message:
        'Las reglas de recomendación son globales: afectarán a todos los diagnósticos que se generen desde ahora.',
      confirmLabel: 'Guardar',
      variant: 'default',
      action: async () => {
        setSaving(true);
        setError(null);
        try {
          const body = {
            name: d.name.trim(),
            scope: d.scope,
            scopeId: d.scopeId || null,
            antecedents: d.antecedent,
            templateEs: d.templateEs,
            severity: d.severity,
            minMu: d.minMu,
            source: d.source.trim() || null,
          };
          if (d.id) await api.put(`/expert-admin/rec-rules/${d.id}`, body);
          else await api.post('/expert-admin/rec-rules', body);
          setDraft(null);
          await load();
        } catch (e) {
          setError(apiErrorMessage(e, 'Error al guardar la regla de recomendación.'));
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const draftInvalid = draft
    ? !draft.name.trim()
      ? 'El nombre es obligatorio.'
      : !draft.templateEs.trim()
        ? 'El texto es obligatorio.'
        : (validateRuleNode(draft.antecedent) ??
          (draft.minMu < 0 || draft.minMu > 1 ? 'μ mínimo debe estar en [0, 1].' : null))
    : null;

  return (
    <div className="space-y-5">
      <InfoBanner icon={MessageSquareText} title="Reglas de recomendación (Tabla Nº 6, p. 78-79)">
        Se disparan cuando el antecedente alcanza el μ mínimo. Placeholders del texto:{' '}
        <code>{'${nombre}'}</code> <code>{'${codigo}'}</code> <code>{'${cpo}'}</code>{' '}
        <code>{'${nivel}'}</code> <code>{'${ajuste}'}</code>. Se listan también las inactivas para
        poder reactivarlas. Una regla con fuente no se borra: se desactiva. Si editas una regla de
        la base G/CE-018, la sincronización respeta tu ajuste.
      </InfoBanner>

      {error && <ErrorMessage message={error} />}
      {notice && (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-300">
          {notice}
        </p>
      )}

      <div className="flex items-center justify-between border-b border-border pb-2">
        <p className="text-sm font-semibold text-foreground">
          {rules.length} regla(s) · {rules.filter((r) => r.isActive).length} activas
        </p>
        {!draft && (
          <Button
            size="sm"
            className="bg-[#E8A838] text-white hover:bg-[#d4952a]"
            onClick={() =>
              setDraft({
                name: '',
                scope: 'component',
                scopeId: '',
                antecedent: { type: 'TERM', factorId: 'SELF', linguisticValue: 'Deficiente' },
                templateEs: '',
                severity: 'warning',
                minMu: 0.5,
                source: '',
              })
            }
          >
            <Plus className="mr-1 size-4" /> Nueva recomendación
          </Button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <LoadingSpinner size="md" />
        </div>
      ) : (
        <div className="space-y-2">
          {rules.map((r) => (
            <div
              key={r.id}
              className={`rounded-lg border p-4 ${r.isActive ? 'border-border bg-card' : 'border-dashed border-border bg-muted/20 opacity-70'}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded bg-muted px-2 py-0.5 font-mono font-medium">
                      {r.name}
                    </span>
                    <Badge className={SEVERITY_CLS[r.severity] ?? SEVERITY_CLS.info!}>
                      {SEVERITY_LABEL[r.severity] ?? r.severity}
                    </Badge>
                    <Badge className="bg-[#1B3A5C]/10 text-[#1B3A5C] dark:text-[#E8A838]">
                      {scopeTarget(r)}
                    </Badge>
                    <span className="text-muted-foreground">μ mín. {r.minMu.toFixed(2)}</span>
                    {!r.isActive && (
                      <span className="italic text-muted-foreground">· inactiva</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    SI {renderAntecedent(r.antecedents, factors)}
                  </p>
                  <p className="text-sm text-foreground">{r.templateEs}</p>
                  {r.source && (
                    <p className="text-xs text-muted-foreground">
                      <BookOpen className="inline size-3 mr-1 -mt-0.5" />
                      {r.source}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2"
                    title="Editar"
                    onClick={() =>
                      setDraft({
                        id: r.id,
                        name: r.name,
                        scope: (r.scope as RecScope) ?? 'component',
                        scopeId: r.scopeId ?? '',
                        antecedent: r.antecedents,
                        templateEs: r.templateEs,
                        severity: r.severity,
                        minMu: r.minMu,
                        source: r.source ?? '',
                      })
                    }
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2"
                    title={r.isActive ? 'Desactivar' : 'Activar'}
                    onClick={() => toggle(r)}
                  >
                    {r.isActive ? (
                      <Power className="size-3.5" />
                    ) : (
                      <PowerOff className="size-3.5 text-muted-foreground" />
                    )}
                  </Button>
                  {r.isActive || !r.source ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                      title={r.source ? 'Desactivar (tiene fuente)' : 'Eliminar'}
                      onClick={() => remove(r)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  ) : (
                    <span className="h-8 w-8" />
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {draft && (
        <div className="rounded-lg border-2 border-[#E8A838]/40 bg-[#FEF7E6]/40 dark:bg-[#E8A838]/5 p-4 space-y-4">
          <p className="text-sm font-semibold text-[#1B3A5C] dark:text-[#E8A838]">
            {draft.id ? `Editar ${draft.name}` : 'Nueva regla de recomendación'}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${fieldId}-rec-name`}
                className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
              >
                Nombre / código
              </label>
              <Input
                id={`${fieldId}-rec-name`}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="font-mono text-sm"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${fieldId}-rec-severity`}
                className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
              >
                Severidad
              </label>
              <Select
                value={draft.severity}
                onValueChange={(v) => setDraft({ ...draft, severity: v })}
              >
                <SelectTrigger id={`${fieldId}-rec-severity`}>
                  <SelectValue
                    placeholder="Severidad…"
                    displayMap={(v) => SEVERITY_LABEL[v] ?? v}
                  />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(SEVERITY_LABEL).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${fieldId}-rec-scope`}
                className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
              >
                Ámbito
              </label>
              <Select
                value={draft.scope}
                onValueChange={(v) =>
                  setDraft({
                    ...draft,
                    scope: v as RecScope,
                    scopeId: '',
                    antecedent: {
                      type: 'TERM',
                      factorId: v === 'global' ? 'PCI' : 'SELF',
                      linguisticValue: 'Deficiente',
                    },
                  })
                }
              >
                <SelectTrigger id={`${fieldId}-rec-scope`}>
                  <SelectValue
                    placeholder="Ámbito…"
                    displayMap={(v) =>
                      (
                        ({
                          global: 'Agregado / PCI',
                          component: 'Componente',
                          factor: 'Factor hoja',
                        }) as Record<string, string>
                      )[v] ?? v
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="global">Agregado / PCI</SelectItem>
                  <SelectItem value="component">Componente</SelectItem>
                  <SelectItem value="factor">Factor hoja</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {draft.scope !== 'global' && (
              <div className="flex flex-col gap-1">
                <label
                  htmlFor={`${fieldId}-rec-scope-id`}
                  className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
                >
                  Restringir a (opcional)
                </label>
                <Select
                  value={draft.scopeId || NONE}
                  onValueChange={(v) => setDraft({ ...draft, scopeId: v === NONE ? '' : v })}
                >
                  <SelectTrigger id={`${fieldId}-rec-scope-id`}>
                    <SelectValue
                      placeholder="Todos"
                      displayMap={(v) =>
                        v === NONE
                          ? 'Todos'
                          : (components.find((c) => c.id === v)?.name ??
                            factors.find((f) => f.id === v)?.name ??
                            v)
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Todos</SelectItem>
                    {(draft.scope === 'component' ? components : factors).map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {x.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Antecedente (SI …)
            </p>
            <RuleNodeEditor
              node={draft.antecedent}
              factors={[]}
              symbolicVars={REC_VARS[draft.scope]}
              onChange={(n) => setDraft({ ...draft, antecedent: n })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor={`${fieldId}-rec-template`}
              className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
            >
              Texto de la recomendación
            </label>
            <textarea
              id={`${fieldId}-rec-template`}
              value={draft.templateEs}
              onChange={(e) => setDraft({ ...draft, templateEs: e.target.value })}
              rows={3}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8A838]/50"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${fieldId}-rec-min-mu`}
                className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
              >
                μ mínimo (0–1)
              </label>
              <Input
                id={`${fieldId}-rec-min-mu`}
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={draft.minMu}
                onChange={(e) => setDraft({ ...draft, minMu: Number(e.target.value) })}
                className="font-mono text-sm"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${fieldId}-rec-source`}
                className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
              >
                Fuente
              </label>
              <Input
                id={`${fieldId}-rec-source`}
                value={draft.source}
                placeholder="Ej. G/CE-018 v2, Tabla Nº 6 (p. 78)"
                onChange={(e) => setDraft({ ...draft, source: e.target.value })}
                className="text-sm"
              />
            </div>
          </div>
          {draftInvalid && <p className="text-xs text-red-600 dark:text-red-400">{draftInvalid}</p>}
          <div className="flex gap-2 border-t border-[#E8A838]/20 pt-2">
            <Button
              size="sm"
              className="bg-[#1B3A5C] text-white hover:bg-[#15304d]"
              onClick={save}
              disabled={saving || draftInvalid !== null}
            >
              {saving ? (
                <Loader2 className="mr-1 size-3.5 animate-spin" />
              ) : (
                <Save className="mr-1 size-3.5" />
              )}
              Guardar
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ''}
        message={confirm?.message ?? ''}
        confirmLabel={confirm?.confirmLabel}
        variant={confirm?.variant}
        onConfirm={async () => {
          const c = confirm;
          setConfirm(null);
          if (c) await c.action();
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

// ─── Engine Config Tab ────────────────────────────────────────────────────────

const CONFIG_GROUPS: Array<{
  label: string;
  key: 'tNorm' | 'tConorm' | 'defuzzMethod';
  opts: readonly string[];
  desc: string;
}> = [
  {
    label: 'T-Norma',
    key: 'tNorm',
    opts: T_NORMS,
    desc: 'Operador AND difuso. Combina antecedentes con "Y".',
  },
  {
    label: 'T-Conorma',
    key: 'tConorm',
    opts: T_CONORMS,
    desc: 'Operador OR difuso. Combina antecedentes con "O".',
  },
  {
    label: 'Defuzzificación',
    key: 'defuzzMethod',
    opts: DEFUZZ_METHODS,
    desc: 'Convierte la salida difusa en un valor crisp [0–1].',
  },
];

function EngineConfigTab({ components }: { components: CosoComponent[] }) {
  const [selectedComponent, setSelectedComponent] = useState('');
  const [config, setConfig] = useState<Partial<EngineConfig>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);

  const comp = components.find((c) => c.id === selectedComponent);
  const escala05 = comp?.escala === 'ESCALA_0_5';

  const loadConfig = async (cid: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<EngineConfig | null>>(
        `/expert-admin/config/component/${cid}`,
      );
      setConfig(
        data.data ?? {
          tNorm: 'min',
          tConorm: 'max',
          defuzzMethod: 'centroid',
          cgrBinaryThreshold: 3,
        },
      );
    } catch (e) {
      setError(apiErrorMessage(e, 'Error al cargar la configuración.'));
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    if (!selectedComponent) return;
    setSaving(true);
    setError(null);
    setSavedOk(false);
    try {
      await api.put('/expert-admin/config', {
        componentId: selectedComponent,
        tNorm: config.tNorm,
        tConorm: config.tConorm,
        defuzzMethod: config.defuzzMethod,
        ...(escala05 &&
          config.cgrBinaryThreshold !== undefined && {
            cgrBinaryThreshold: config.cgrBinaryThreshold,
          }),
      });
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
    } catch (e) {
      setError(apiErrorMessage(e, 'Error al guardar la configuración.'));
    } finally {
      setSaving(false);
    }
  };

  const isDefault =
    config.tNorm === 'min' && config.tConorm === 'max' && config.defuzzMethod === 'centroid';

  return (
    <div className="space-y-5">
      <InfoBanner icon={Settings} title="Operadores del motor Mamdani (v3 G/CE-018)">
        Define los operadores con que se evalúan las reglas del componente. La configuración
        estándar (min · max · centroide) reproduce la Tabla Nº 4. El agregado (formulario/PCI) usa
        la configuración del único componente de la instancia.
        <br />
        <span className="text-xs text-muted-foreground">
          Los antiguos “operador de agregación” y “habilitar Mamdani” ya no se usan en el motor v3:
          el CPO se agrega con Factor de Corrección (G/CE-018 p. 53) y la inferencia difusa está
          siempre activa, por eso no se muestran.
        </span>
      </InfoBanner>

      <ComponentPicker
        components={components}
        value={selectedComponent}
        onChange={(v) => {
          setSelectedComponent(v);
          if (v) void loadConfig(v);
        }}
      />

      {error && <ErrorMessage message={error} />}

      {!selectedComponent && !loading && (
        <EmptyState
          icon={Settings}
          title="Selecciona un componente"
          description="Cada componente tiene su configuración de operadores."
        />
      )}

      {loading && (
        <div className="flex justify-center py-8">
          <LoadingSpinner size="md" />
        </div>
      )}

      {selectedComponent && !loading && (
        <div className="space-y-4">
          {isDefault && (
            <div className="rounded-md border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
              ✓ Configuración estándar Mamdani (min · max · centroide).
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {CONFIG_GROUPS.map((g) => {
              const currentValue = (config as Record<string, string>)[g.key] ?? '';
              const info = OPERATOR_INFO[currentValue];
              return (
                <div key={g.key} className="rounded-lg border border-border bg-card p-4 space-y-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{g.label}</p>
                    <p className="text-xs text-muted-foreground">{g.desc}</p>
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

          <div className="rounded-lg border border-border bg-card p-4 space-y-2">
            <p className="text-sm font-semibold text-foreground">Umbral de eficacia 0/1</p>
            {escala05 ? (
              <div className="flex items-center gap-3">
                <Input
                  type="number"
                  min={1}
                  max={5}
                  step={1}
                  className="w-24 font-mono"
                  value={config.cgrBinaryThreshold ?? 3}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, cgrBinaryThreshold: Number(e.target.value) }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Plantilla CE/18 (escala 0–5): calificación ≥ umbral → eficacia 1.
                </p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Los cuestionarios G/CE-018 v2 son <strong>binarios</strong> (§5.16.2 f, p. 51: “0” ó
                “1”): el umbral es 1 y no se configura. Solo las plantillas CE/18 anteriores (escala
                0–5) usan un umbral configurable.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
            <div className="text-xs text-muted-foreground">
              Los cambios se aplican a futuros diagnósticos. Los diagnósticos emitidos se conservan
              (versionados).
            </div>
            <div className="flex items-center gap-3">
              {savedOk && (
                <span className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="size-3.5" />
                  Configuración guardada
                </span>
              )}
              <Button
                className="bg-[#1B3A5C] text-white hover:bg-[#15304d]"
                onClick={save}
                disabled={saving}
              >
                {saving ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <Save className="mr-1.5 size-4" />
                )}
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

// ─── Reglas de producción (solo lectura) ─────────────────────────────────────

type ValorHecho = string | number | boolean;
type Condicion =
  | { hecho: string; igual: ValorHecho }
  | { hecho: string; distinto: ValorHecho }
  | { hecho: string; en: ValorHecho[] };
interface ReglaProduccion {
  code: string;
  descripcion: string;
  fuente: string;
  si: Condicion[];
  entonces: Record<string, ValorHecho>;
}

const HECHO_LABEL: Record<string, string> = {
  diseno: 'Diseño',
  eficacia: 'Eficacia',
  nivelComponente: 'Nivel del componente',
  tipoDeficiencia: 'Tipo de deficiencia',
  afectaEficacia: 'Afecta la eficacia',
  significatividad: 'Significatividad',
  subtitulo: 'Subtítulo del informe',
  condicion: 'Condición',
  causa: 'Causa',
};

const fmtValor = (v: ValorHecho) =>
  typeof v === 'boolean' ? (v ? 'sí' : 'no') : String(v).replaceAll('_', ' ');

function fmtCondicion(c: Condicion): string {
  const h = HECHO_LABEL[c.hecho] ?? c.hecho;
  if ('igual' in c) return `${h} = ${fmtValor(c.igual)}`;
  if ('distinto' in c) return `${h} ≠ ${fmtValor(c.distinto)}`;
  return `${h} ∈ {${c.en.map(fmtValor).join(', ')}}`;
}

function ProductionRulesTab() {
  const [reglas, setReglas] = useState<ReglaProduccion[]>([]);
  const [kbVersion, setKbVersion] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<ApiResponse<{ kbVersion: string; reglas: ReglaProduccion[] }>>(
        '/expert-admin/production-rules',
      )
      .then(({ data }) => {
        setReglas(data.data?.reglas ?? []);
        setKbVersion(data.data?.kbVersion ?? '');
      })
      .catch((e) => setError(apiErrorMessage(e, 'Error al cargar las reglas de producción.')))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-[#1B3A5C]/20 bg-[#1B3A5C]/5 p-3 text-sm text-foreground">
        <Info className="size-4 mt-0.5 shrink-0 text-[#1B3A5C]" />
        <p>
          Reglas compuestas que se encadenan hacia adelante sobre cada control: la Tabla Nº 5
          concluye el tipo de deficiencia, la Tabla Nº 6 la clasifica según el nivel del componente
          y la p. 79 fija cómo se informa. Son de solo lectura: están versionadas en la base{' '}
          {kbVersion} porque determinan el tipo de deficiencia que se guarda en cada respuesta.
        </p>
      </div>
      <ul className="space-y-3">
        {reglas.map((r) => (
          <li key={r.code} className="rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#1B3A5C] px-2 py-0.5 font-mono text-xs font-bold text-white">
                {r.code}
              </span>
              <span className="text-sm font-medium text-foreground">{r.descripcion}</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-bold text-muted-foreground">SI</span>
              {r.si.map((c, i) => (
                <span key={`${r.code}-si-${c.hecho}`} className="flex items-center gap-1.5">
                  {i > 0 && <span className="font-bold text-muted-foreground">Y</span>}
                  <span className="rounded border border-border bg-muted px-2 py-0.5">
                    {fmtCondicion(c)}
                  </span>
                </span>
              ))}
              <ArrowRight className="size-3.5 text-muted-foreground" />
              <span className="font-bold text-muted-foreground">ENTONCES</span>
              {Object.entries(r.entonces).map(([h, v]) => (
                <span
                  key={`${r.code}-then-${h}`}
                  className="rounded border border-[#E8A838]/50 bg-[#E8A838]/10 px-2 py-0.5"
                >
                  {HECHO_LABEL[h] ?? h} = {fmtValor(v)}
                </span>
              ))}
            </div>
            <p className="mt-2 flex items-start gap-1 text-[11px] text-muted-foreground">
              <BookOpen className="size-3 mt-0.5 shrink-0" />
              {r.fuente}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

type TabKey = 'factor-mfs' | 'output-mfs' | 'rules' | 'production' | 'rec-rules' | 'config';

const TABS: Array<{ key: TabKey; icon: typeof Sliders; title: string; desc: string }> = [
  {
    key: 'factor-mfs',
    icon: Sliders,
    title: 'MFs de factores',
    desc: 'Fuzzificación del CPO (Tabla Nº 4)',
  },
  { key: 'output-mfs', icon: Target, title: 'MFs de salida', desc: 'Universo de la inferencia' },
  {
    key: 'rules',
    icon: Network,
    title: 'Reglas de inferencia',
    desc: 'Base G/CE-018 y específicas',
  },
  {
    key: 'production',
    icon: Workflow,
    title: 'Reglas de producción',
    desc: 'Tablas Nº 5-6 y p. 79',
  },
  { key: 'rec-rules', icon: MessageSquareText, title: 'Recomendaciones', desc: 'Tabla Nº 6' },
  { key: 'config', icon: Settings, title: 'Operadores', desc: 'AND / OR / defuzzificación' },
];

export default function ExpertConfigPage() {
  const [components, setComponents] = useState<CosoComponent[]>([]);
  const [factors, setFactors] = useState<Factor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('rules');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: tData } = await api.get<
        ApiResponse<Array<{ id: string; formCode: string; name: string; escala?: string | null }>>
      >('/questionnaires/templates');
      const templates = tData.data ?? [];
      if (templates.length === 0) {
        setLoading(false);
        return;
      }

      type FactorNode = { id: string; name: string; code?: string | null; children?: FactorNode[] };
      type DetailData = {
        escala?: string | null;
        components: Array<{ id: string; name: string; orderIndex: number; factors: FactorNode[] }>;
      };

      const details = await Promise.all(
        templates.map((t) =>
          api
            .get<ApiResponse<DetailData>>(`/questionnaires/templates/${t.formCode}`)
            .then((r) => r.data.data),
        ),
      );

      const allComponents: CosoComponent[] = [];
      const allFactors: Factor[] = [];
      function flatten(nodes: FactorNode[], compId: string) {
        for (const f of nodes) {
          allFactors.push({ id: f.id, name: f.name, code: f.code, componentId: compId });
          if (f.children?.length) flatten(f.children, compId);
        }
      }
      details.forEach((detail, i) => {
        if (!detail?.components) return;
        const t = templates[i]!;
        for (const c of detail.components) {
          allComponents.push({
            id: c.id,
            name: c.name,
            orderIndex: c.orderIndex,
            templateName: t.formCode,
            escala: detail.escala ?? t.escala ?? null,
          });
          flatten(c.factors ?? [], c.id);
        }
      });
      setComponents(allComponents.sort((a, b) => a.orderIndex - b.orderIndex));
      setFactors(allFactors);
    } catch (e) {
      setError(apiErrorMessage(e, 'Error al cargar la configuración del motor.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading)
    return (
      <div className="flex items-center justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  if (error)
    return (
      <div className="p-6">
        <ErrorMessage message={error} />
      </div>
    );

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1400px] mx-auto">
      <div className="flex flex-col gap-3 border-b border-border pb-5">
        <div className="flex items-start gap-4">
          <div className="flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#1B3A5C] to-[#0F2440] shrink-0">
            <Brain className="size-6 text-[#E8A838]" />
          </div>
          <div className="flex-1">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#E8A838]">
              Motor experto v3 · Base de conocimiento G/CE-018 v2
            </p>
            <h1 className="text-2xl font-bold text-foreground">Configuración del Motor</h1>
            <p className="mt-1 text-sm text-muted-foreground leading-relaxed max-w-3xl">
              El motor califica cada control con eficacia 0/1 (§5.16.2 f), calcula el CPO por
              factor, componente y agregado con Factor de Corrección, y lo clasifica con la{' '}
              <strong>Tabla Nº 4</strong>: Ineficaz · Eficaz con salvedades · Eficaz. Los cambios
              aquí son globales y quedan en el registro de auditoría.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Componentes
          </p>
          <p className="text-2xl font-bold text-foreground">{components.length}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Factores
          </p>
          <p className="text-2xl font-bold text-foreground">{factors.length}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Niveles (Tabla Nº 4)
          </p>
          <p className="text-2xl font-bold text-foreground">3</p>
          <p className="text-[10px] text-muted-foreground">Ineficaz · Salvedades · Eficaz</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Motor
          </p>
          <p className="text-sm font-bold text-foreground mt-0.5">v3-gce018</p>
          <p className="text-[10px] text-muted-foreground">Mamdani + CGR oficial</p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabKey)}>
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 h-auto">
          {TABS.map((t) => (
            <TabsTrigger
              key={t.key}
              value={t.key}
              className="flex flex-col items-start gap-0.5 py-3 px-4 data-[state=active]:bg-[#1B3A5C] data-[state=active]:text-white"
            >
              <div className="flex items-center gap-2">
                <t.icon className="size-4" />
                <span className="font-semibold">{t.title}</span>
              </div>
              <span className="text-[11px] opacity-80 font-normal">{t.desc}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="factor-mfs" className="mt-4">
          <Card>
            <CardContent className="pt-6">
              <FactorMFsTab factors={factors} components={components} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="output-mfs" className="mt-4">
          <Card>
            <CardContent className="pt-6">
              <OutputMFsTab components={components} />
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
        <TabsContent value="production" className="mt-4">
          <Card>
            <CardContent className="pt-6">
              <ProductionRulesTab />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="rec-rules" className="mt-4">
          <Card>
            <CardContent className="pt-6">
              <RecRulesTab components={components} factors={factors} />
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
