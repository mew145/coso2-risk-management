import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@components/ui/button';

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
const HEDGE_OPTIONS: Array<HedgeType | ''> = ['', 'very', 'somewhat', 'extremely', 'more_or_less', 'not'];
const HEDGE_LABELS: Record<string, string> = {
  '': 'ninguno', very: 'muy', somewhat: 'algo', extremely: 'extremadamente', more_or_less: 'más o menos', not: 'no',
};

const SELECT_CLS = 'rounded border border-input bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-ring';

export function RuleNodeEditor({ node, factors, onChange, onRemove, depth = 0 }: RuleNodeEditorProps) {
  const indent = depth * 12;

  if (node.type === 'TERM') {
    return (
      <div className="flex items-center gap-2 flex-wrap" style={{ marginLeft: indent }}>
        <select
          className={SELECT_CLS}
          value={node.factorId}
          onChange={(e) => onChange({ ...node, factorId: e.target.value })}
        >
          <option value="">Factor…</option>
          {factors.map((f) => <option key={f.id} value={f.id}>{f.name}{f.code ? ` (${f.code})` : ''}</option>)}
        </select>
        <span className="text-xs text-muted-foreground">es</span>
        <select
          className={SELECT_CLS}
          value={node.hedge ?? ''}
          onChange={(e) => onChange({ ...node, hedge: (e.target.value as HedgeType) || undefined })}
        >
          {HEDGE_OPTIONS.map((h) => <option key={h} value={h}>{HEDGE_LABELS[h]}</option>)}
        </select>
        <select
          className={SELECT_CLS}
          value={node.linguisticValue}
          onChange={(e) => onChange({ ...node, linguisticValue: e.target.value as Linguistic })}
        >
          {LINGUISTIC_OPTIONS.map((lv) => <option key={lv} value={lv}>{lv}</option>)}
        </select>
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
