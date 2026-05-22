import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@components/ui/button';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@components/ui/select';

type Linguistic = 'Deficiente' | 'Aceptable' | 'Satisfactorio';
type HedgeType = 'very' | 'somewhat' | 'extremely' | 'more_or_less' | 'not';

export interface RuleNodeTerm {
  type: 'TERM';
  factorId: string;
  linguisticValue: Linguistic;
  hedge?: HedgeType;
}

export interface RuleNodeAnd {
  type: 'AND';
  children: RuleNode[];
}

export interface RuleNodeOr {
  type: 'OR';
  children: RuleNode[];
}

export interface RuleNodeNot {
  type: 'NOT';
  child: RuleNode;
}

export type RuleNode = RuleNodeTerm | RuleNodeAnd | RuleNodeOr | RuleNodeNot;

interface Factor {
  id: string;
  name: string;
  code?: string | null;
}

interface RuleNodeEditorProps {
  node: RuleNode;
  factors: Factor[];
  onChange: (node: RuleNode) => void;
  onRemove?: () => void;
  depth?: number;
}

const LINGUISTIC_OPTIONS: Linguistic[] = ['Deficiente', 'Aceptable', 'Satisfactorio'];
const NONE = '__none__';
const HEDGE_OPTIONS: string[] = [NONE, 'very', 'somewhat', 'extremely', 'more_or_less', 'not'];
const HEDGE_LABELS: Record<string, string> = {
  [NONE]: '— sin modificador —', very: 'muy', somewhat: 'algo', extremely: 'extremadamente', more_or_less: 'más o menos', not: 'no',
};

export function RuleNodeEditor({ node, factors, onChange, onRemove, depth = 0 }: RuleNodeEditorProps) {
  const indent = depth * 12;

  if (node.type === 'TERM') {
    return (
      <div className="flex items-center gap-2 flex-wrap" style={{ marginLeft: indent }}>
        <div className="min-w-[200px]">
          <Select
            value={node.factorId}
            onValueChange={(v) => onChange({ ...node, factorId: v })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue
                placeholder="Factor…"
                displayMap={(v) => {
                  const f = factors.find((ff) => ff.id === v);
                  if (!f) return '';
                  return f.code ? `${f.code} · ${f.name}` : f.name;
                }}
              />
            </SelectTrigger>
            <SelectContent>
              {factors.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.code ? <span className="font-mono text-muted-foreground mr-2">{f.code}</span> : null}
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span className="text-xs text-muted-foreground">es</span>
        <div className="w-[150px]">
          <Select
            value={node.hedge ?? NONE}
            onValueChange={(v) => onChange({ ...node, hedge: v === NONE ? undefined : (v as HedgeType) })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="modificador" />
            </SelectTrigger>
            <SelectContent>
              {HEDGE_OPTIONS.map((h) => <SelectItem key={h} value={h}>{HEDGE_LABELS[h]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="w-[130px]">
          <Select
            value={node.linguisticValue}
            onValueChange={(v) => onChange({ ...node, linguisticValue: v as Linguistic })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="Nivel…" />
            </SelectTrigger>
            <SelectContent>
              {LINGUISTIC_OPTIONS.map((lv) => <SelectItem key={lv} value={lv}>{lv}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {onRemove && (
          <Button size="icon" variant="ghost" className="size-6 text-red-500 hover:text-red-700" onClick={onRemove}>
            <Trash2 className="size-3" />
          </Button>
        )}
      </div>
    );
  }

  if (node.type === 'NOT') {
    return (
      <div style={{ marginLeft: indent }} className="space-y-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-purple-700 uppercase">NOT</span>
          {onRemove && (
            <Button size="icon" variant="ghost" className="size-6 text-red-500" onClick={onRemove}>
              <Trash2 className="size-3" />
            </Button>
          )}
        </div>
        <RuleNodeEditor
          node={node.child}
          factors={factors}
          depth={depth + 1}
          onChange={(child) => onChange({ type: 'NOT', child })}
        />
      </div>
    );
  }

  // AND / OR
  const color = node.type === 'AND' ? 'text-blue-700' : 'text-orange-600';

  const addTerm = () => {
    const newChild: RuleNodeTerm = { type: 'TERM', factorId: '', linguisticValue: 'Deficiente' };
    onChange({ ...node, children: [...node.children, newChild] } as RuleNodeAnd | RuleNodeOr);
  };

  const addGroup = (t: 'AND' | 'OR' | 'NOT') => {
    const newChild: RuleNode =
      t === 'NOT'
        ? { type: 'NOT', child: { type: 'TERM', factorId: '', linguisticValue: 'Deficiente' } }
        : { type: t, children: [] };
    onChange({ ...node, children: [...node.children, newChild] } as RuleNodeAnd | RuleNodeOr);
  };

  return (
    <div style={{ marginLeft: indent }} className="rounded border border-dashed border-border p-2 space-y-2">
      <div className="flex items-center gap-2">
        <span className={`text-xs font-bold uppercase ${color}`}>{node.type}</span>
        {onRemove && (
          <Button size="icon" variant="ghost" className="size-6 text-red-500" onClick={onRemove}>
            <Trash2 className="size-3" />
          </Button>
        )}
      </div>
      {node.children.map((child, i) => (
        <RuleNodeEditor
          key={i}
          node={child}
          factors={factors}
          depth={0}
          onChange={(updated) => {
            const updated_children = [...node.children];
            updated_children[i] = updated;
            onChange({ ...node, children: updated_children } as RuleNodeAnd | RuleNodeOr);
          }}
          onRemove={() => {
            const updated_children = node.children.filter((_, idx) => idx !== i);
            onChange({ ...node, children: updated_children } as RuleNodeAnd | RuleNodeOr);
          }}
        />
      ))}
      <div className="flex gap-1 flex-wrap">
        <Button size="sm" variant="outline" className="h-6 text-xs" onClick={addTerm}>
          <Plus className="size-3 mr-1" /> TERM
        </Button>
        <Button size="sm" variant="outline" className="h-6 text-xs" onClick={() => addGroup('AND')}>
          <Plus className="size-3 mr-1" /> AND
        </Button>
        <Button size="sm" variant="outline" className="h-6 text-xs" onClick={() => addGroup('OR')}>
          <Plus className="size-3 mr-1" /> OR
        </Button>
        <Button size="sm" variant="outline" className="h-6 text-xs" onClick={() => addGroup('NOT')}>
          <Plus className="size-3 mr-1" /> NOT
        </Button>
      </div>
    </div>
  );
}
