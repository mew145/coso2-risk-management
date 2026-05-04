import { useCallback, useEffect, useState } from 'react';
import { Brain, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@components/ui/tabs';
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

interface OutputMF {
  id: string;
  componentId: string;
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
const T_NORMS = ['min', 'product', 'lukasiewicz'] as const;
const T_CONORMS = ['max', 'bounded_sum', 'algebraic_sum'] as const;
const DEFUZZ_METHODS = ['centroid', 'mom', 'som', 'lom', 'bisector', 'weighted_avg'] as const;
const AGG_OPS = ['owa', 'weighted_mean', 'min', 'max'] as const;

const SELECT_CLS = 'rounded border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring';

// ─── FactorMFsTab ─────────────────────────────────────────────────────────────

function FactorMFsTab({ factors, templateId }: { factors: Factor[]; templateId: string }) {
  const [selectedFactor, setSelectedFactor] = useState('');
  const [mfs, setMfs] = useState<MFConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  void templateId;

  const loadMFs = async (factorId: string) => {
    setLoading(true);
    try {
      const { data } = await api.get<ApiResponse<MFConfig[]>>(`/expert-admin/mfs/factor/${factorId}`);
      if (data.success && data.data) setMfs(data.data);
    } catch { setError('Error al cargar MFs'); }
    finally { setLoading(false); }
  };

  const handleFactorChange = (fid: string) => {
    setSelectedFactor(fid);
    if (fid) loadMFs(fid);
    else setMfs([]);
  };

  const saveMF = async (mf: Partial<MFConfig> & { factorId: string; name: string }) => {
    setSaving(mf.name);
    try {
      await api.put('/expert-admin/mfs/factor', mf);
      await loadMFs(mf.factorId);
    } catch { setError('Error al guardar MF'); }
    finally { setSaving(null); }
  };

  const mfsForViz = LINGUISTIC.map((name) => {
    const found = mfs.find((m) => m.name === name);
    return found ? { name, type: found.type, params: found.parameters } : { name, type: 'triangular', params: name === 'Deficiente' ? [0, 0, 0.5] : name === 'Aceptable' ? [0.3, 0.5, 0.7] : [0.5, 1, 1] };
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground">Factor</label>
        <select value={selectedFactor} onChange={(e) => handleFactorChange(e.target.value)} className={SELECT_CLS}>
          <option value="">Seleccionar factor…</option>
          {factors.map((f) => <option key={f.id} value={f.id}>{f.name}{f.code ? ` (${f.code})` : ''}</option>)}
        </select>
      </div>
      {error && <ErrorMessage message={error} />}
      {loading && <LoadingSpinner size="sm" />}
      {selectedFactor && !loading && (
        <>
          <div className="flex justify-center">
            <MFVisualizer mfs={mfsForViz} width={320} height={90} />
          </div>
          {LINGUISTIC.map((name) => {
            const existing = mfs.find((m) => m.name === name);
            const [type, setType] = useState<string>(existing?.type ?? 'triangular');
            const [params, setParams] = useState<string>((existing?.parameters ?? (name === 'Deficiente' ? [0, 0, 0.5] : name === 'Aceptable' ? [0.3, 0.5, 0.7] : [0.5, 1, 1])).join(','));
            return (
              <div key={name} className="rounded border border-border p-3 space-y-2">
                <p className="text-sm font-medium">{name}</p>
                <div className="flex gap-2 flex-wrap">
                  <select value={type} onChange={(e) => setType(e.target.value)} className={SELECT_CLS + ' w-40'}>
                    {MF_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <Input
                    value={params}
                    onChange={(e) => setParams(e.target.value)}
                    placeholder="params: 0,0.5,1"
                    className="w-48 text-xs font-mono"
                  />
                  <Button
                    size="sm"
                    className="bg-[#1B3A5C] text-white hover:bg-[#15304d]"
                    disabled={saving === name}
                    onClick={() => saveMF({ factorId: selectedFactor, name, type, parameters: params.split(',').map(Number) })}
                  >
                    {saving === name ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                    Guardar
                  </Button>
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

// ─── RulesTab ─────────────────────────────────────────────────────────────────

function RulesTab({ components, factors }: { components: CosoComponent[]; factors: Factor[] }) {
  const [selectedComponent, setSelectedComponent] = useState('');
  const [rules, setRules] = useState<FuzzyRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newRule, setNewRule] = useState<{ antecedent: RuleNode; consequent: string; weight: number } | null>(null);

  const loadRules = async (cid: string) => {
    setLoading(true);
    try {
      const { data } = await api.get<ApiResponse<FuzzyRule[]>>(`/expert-admin/rules/component/${cid}`);
      if (data.success && data.data) setRules(data.data);
    } catch { setError('Error al cargar reglas'); }
    finally { setLoading(false); }
  };

  const handleComponentChange = (cid: string) => {
    setSelectedComponent(cid);
    setNewRule(null);
    if (cid) loadRules(cid);
    else setRules([]);
  };

  const deleteRule = async (id: string) => {
    try {
      await api.delete(`/expert-admin/rules/${id}`);
      setRules((prev) => prev.filter((r) => r.id !== id));
    } catch { setError('Error al eliminar regla'); }
  };

  const toggleActive = async (rule: FuzzyRule) => {
    try {
      await api.put(`/expert-admin/rules/${rule.id}`, { isActive: !rule.isActive });
      setRules((prev) => prev.map((r) => r.id === rule.id ? { ...r, isActive: !r.isActive } : r));
    } catch { setError('Error al actualizar regla'); }
  };

  const saveNewRule = async () => {
    if (!newRule || !selectedComponent) return;
    setSaving(true);
    try {
      await api.post('/expert-admin/rules', {
        componentId: selectedComponent,
        antecedents: newRule.antecedent,
        consequent: { linguisticValue: newRule.consequent },
        weight: newRule.weight,
      });
      await loadRules(selectedComponent);
      setNewRule(null);
    } catch { setError('Error al crear regla'); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground">Componente</label>
        <select value={selectedComponent} onChange={(e) => handleComponentChange(e.target.value)} className={SELECT_CLS}>
          <option value="">Seleccionar componente…</option>
          {components.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {error && <ErrorMessage message={error} />}
      {loading && <LoadingSpinner size="sm" />}
      {selectedComponent && !loading && (
        <>
          <div className="space-y-2">
            {rules.length === 0 && <p className="text-sm text-muted-foreground">Sin reglas para este componente.</p>}
            {rules.map((rule) => (
              <div key={rule.id} className={`rounded border p-3 space-y-1 ${rule.isActive ? 'border-border' : 'opacity-50 border-dashed'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-muted-foreground">{rule.id.slice(0, 8)}…</span>
                    <span className="text-xs">→ <strong>{rule.consequent.linguisticValue}</strong> (w={rule.weight})</span>
                  </div>
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" className="h-6 text-xs" onClick={() => toggleActive(rule)}>
                      {rule.isActive ? 'Deshabilitar' : 'Habilitar'}
                    </Button>
                    <Button size="icon" variant="ghost" className="size-6 text-red-500" onClick={() => deleteRule(rule.id)}>
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                </div>
                <pre className="text-xs bg-muted/30 rounded p-2 overflow-x-auto">{JSON.stringify(rule.antecedents, null, 2)}</pre>
              </div>
            ))}
          </div>
          {!newRule ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setNewRule({ antecedent: { type: 'TERM', factorId: '', linguisticValue: 'Deficiente' }, consequent: 'Deficiente', weight: 1 })}
            >
              <Plus className="size-4 mr-1" /> Nueva regla
            </Button>
          ) : (
            <div className="rounded border border-border p-3 space-y-3">
              <p className="text-sm font-medium">Nueva regla</p>
              <RuleNodeEditor
                node={newRule.antecedent}
                factors={factors.filter((f) => components.find((c) => c.id === selectedComponent) ? true : false)}
                onChange={(node) => setNewRule((r) => r ? { ...r, antecedent: node } : r)}
              />
              <div className="flex gap-2 flex-wrap items-center">
                <span className="text-xs text-muted-foreground">Consecuente:</span>
                <select value={newRule.consequent} onChange={(e) => setNewRule((r) => r ? { ...r, consequent: e.target.value } : r)} className={SELECT_CLS}>
                  {LINGUISTIC.map((lv) => <option key={lv} value={lv}>{lv}</option>)}
                </select>
                <span className="text-xs text-muted-foreground">Peso:</span>
                <Input
                  type="number"
                  min={0}
                  max={1}
                  step={0.1}
                  value={newRule.weight}
                  onChange={(e) => setNewRule((r) => r ? { ...r, weight: Number(e.target.value) } : r)}
                  className="w-20 text-xs"
                />
              </div>
              <div className="flex gap-2">
                <Button size="sm" className="bg-[#1B3A5C] text-white hover:bg-[#15304d]" onClick={saveNewRule} disabled={saving}>
                  {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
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

// ─── EngineConfigTab ──────────────────────────────────────────────────────────

function EngineConfigTab({ components }: { components: CosoComponent[] }) {
  const [selectedComponent, setSelectedComponent] = useState('');
  const [config, setConfig] = useState<Partial<EngineConfig>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadConfig = async (cid: string) => {
    setLoading(true);
    try {
      const { data } = await api.get<ApiResponse<EngineConfig | null>>(`/expert-admin/config/component/${cid}`);
      setConfig(data.data ?? { tNorm: 'min', tConorm: 'max', defuzzMethod: 'centroid', aggregationOperator: 'owa' });
    } catch { setError('Error al cargar config'); }
    finally { setLoading(false); }
  };

  const save = async () => {
    if (!selectedComponent) return;
    setSaving(true);
    try {
      await api.put('/expert-admin/config', { componentId: selectedComponent, ...config });
    } catch { setError('Error al guardar config'); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground">Componente</label>
        <select value={selectedComponent} onChange={(e) => { setSelectedComponent(e.target.value); if (e.target.value) loadConfig(e.target.value); }} className={SELECT_CLS}>
          <option value="">Seleccionar componente…</option>
          {components.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {error && <ErrorMessage message={error} />}
      {loading && <LoadingSpinner size="sm" />}
      {selectedComponent && !loading && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {([['T-Norm', 'tNorm', T_NORMS], ['T-Conorma', 'tConorm', T_CONORMS], ['Defuzzificación', 'defuzzMethod', DEFUZZ_METHODS], ['Agregación', 'aggregationOperator', AGG_OPS]] as const).map(([label, key, opts]) => (
            <div key={key} className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">{label}</label>
              <select
                value={(config as Record<string, string>)[key] ?? ''}
                onChange={(e) => setConfig((c) => ({ ...c, [key]: e.target.value }))}
                className={SELECT_CLS}
              >
                {(opts as readonly string[]).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          ))}
          <div className="sm:col-span-2">
            <Button className="bg-[#1B3A5C] text-white hover:bg-[#15304d]" onClick={save} disabled={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Guardar configuración
            </Button>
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
  const [templateId, setTemplateId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: tData } = await api.get<ApiResponse<Array<{ id: string; formCode: string; name: string }>>>('/questionnaires/templates');
      const templates = tData.data ?? [];
      if (templates.length === 0) { setLoading(false); return; }
      const first = templates[0]!;
      setTemplateId(first.id);

      type FactorNode = { id: string; name: string; code?: string | null; children?: FactorNode[] };
      type DetailData = { components: Array<{ id: string; name: string; orderIndex: number; factors: FactorNode[] }> };
      const { data: detailData } = await api.get<ApiResponse<DetailData>>(`/questionnaires/templates/${first.formCode}`);

      const detail = detailData.data;
      if (detail?.components) {
        setComponents(detail.components.map((c) => ({ id: c.id, name: c.name, orderIndex: c.orderIndex })));
        const allFactors: Factor[] = [];
        function flatten(nodes: FactorNode[], compId: string) {
          for (const f of nodes) {
            allFactors.push({ id: f.id, name: f.name, code: f.code, componentId: compId });
            if (f.children?.length) flatten(f.children, compId);
          }
        }
        for (const comp of detail.components) flatten(comp.factors ?? [], comp.id);
        setFactors(allFactors);
      }
    } catch {
      setError('Error al cargar la configuración del motor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div className="flex items-center justify-center py-12"><LoadingSpinner size="lg" /></div>;
  if (error) return <div className="p-6"><ErrorMessage message={error} /></div>;

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-[#1B3A5C]">
          <Brain className="size-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[#1B3A5C]">Configuración Motor Experto</h1>
          <p className="text-sm text-muted-foreground">Editar MFs de factores, reglas fuzzy y configuración del motor Mamdani</p>
        </div>
      </div>

      <Tabs defaultValue="rules">
        <TabsList>
          <TabsTrigger value="rules">Reglas Fuzzy</TabsTrigger>
          <TabsTrigger value="factor-mfs">MFs de Factores</TabsTrigger>
          <TabsTrigger value="config">Config Motor</TabsTrigger>
        </TabsList>

        <TabsContent value="rules">
          <Card>
            <CardHeader><CardTitle className="text-sm text-muted-foreground">Reglas Fuzzy por Componente</CardTitle></CardHeader>
            <CardContent>
              <RulesTab components={components} factors={factors} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="factor-mfs">
          <Card>
            <CardHeader><CardTitle className="text-sm text-muted-foreground">Funciones de Pertenencia de Factores</CardTitle></CardHeader>
            <CardContent>
              <FactorMFsTab factors={factors} templateId={templateId} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="config">
          <Card>
            <CardHeader><CardTitle className="text-sm text-muted-foreground">Configuración del Motor por Componente</CardTitle></CardHeader>
            <CardContent>
              <EngineConfigTab components={components} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
