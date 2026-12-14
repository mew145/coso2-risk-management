import { Button } from '@components/ui/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { Plus, Trash2 } from 'lucide-react';
import { SYMBOLIC_VARS, type SymbolicVarId, variableLabel } from './ruleVariables';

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
  /** Variables simbólicas G/CE-018 ofrecidas además de los factores (default: todas) */
  symbolicVars?: readonly SymbolicVarId[];
}

const LINGUISTIC_OPTIONS: Linguistic[] = ['Deficiente', 'Aceptable', 'Satisfactorio'];
const NONE = '__none__';
const HEDGE_OPTIONS: string[] = [NONE, 'very', 'somewhat', 'extremely', 'more_or_less', 'not'];
const HEDGE_LABELS: Record<string, string> = {
  [NONE]: '— sin modificador —',
  very: 'muy',
  somewhat: 'algo',
  extremely: 'extremadamente',
  more_or_less: 'más o menos',
  not: 'no',
};

const emptyTerm = (): RuleNodeTerm => ({
  type: 'TERM',
  factorId: '',
  linguisticValue: 'Deficiente',
});

export function RuleNodeEditor({
  node,
  factors,
  onChange,
  onRemove,
  depth = 0,
  symbolicVars,
}: RuleNodeEditorProps) {
  const indent = depth * 12;
  const vars = SYMBOLIC_VARS.filter((v) => !symbolicVars || symbolicVars.includes(v.id));

  if (node.type === 'TERM') {
    return (
      <div className="flex items-center gap-2 flex-wrap" style={{ marginLeft: indent }}>
        <div className="min-w-[200px]">
          <Select value={node.factorId} onValueChange={(v) => onChange({ ...node, factorId: v })}>
            <SelectTrigger className={`h-8 text-xs ${node.factorId ? '' : 'border-red-400'}`}>
              <SelectValue
                placeholder="Variable o factor…"
                displayMap={(v) => (v ? variableLabel(v, factors) : '')}
              />
            </SelectTrigger>
            <SelectContent>
              {vars.length > 0 && (
                <SelectGroup>
                  <SelectGroupLabel>Variables G/CE-018</SelectGroupLabel>
                  {vars.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      <span className="font-medium">{v.label}</span>
                      <span className="ml-2 font-mono text-[10px] text-muted-foreground">
                        {v.id}
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              {factors.length > 0 && (
                <SelectGroup>
                  <SelectGroupLabel>Factores</SelectGroupLabel>
                  {factors.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.code ? (
                        <span className="font-mono text-muted-foreground mr-2">{f.code}</span>
                      ) : null}
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        </div>
        <span className="text-xs text-muted-foreground">es</span>
        <div className="w-[150px]">
          <Select
            value={node.hedge ?? NONE}
            onValueChange={(v) =>
              onChange({ ...node, hedge: v === NONE ? undefined : (v as HedgeType) })
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="modificador" />
            </SelectTrigger>
            <SelectContent>
              {HEDGE_OPTIONS.map((h) => (
                <SelectItem key={h} value={h}>
                  {HEDGE_LABELS[h]}
                </SelectItem>
              ))}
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
              {LINGUISTIC_OPTIONS.map((lv) => (
                <SelectItem key={lv} value={lv}>
                  {lv}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {onRemove && (
          <Button
            size="icon"
            variant="ghost"
            className="size-6 text-red-500 hover:text-red-700"
            onClick={onRemove}
          >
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
          symbolicVars={symbolicVars}
          depth={depth + 1}
          onChange={(child) => onChange({ type: 'NOT', child })}
        />
      </div>
    );
  }

  // AND / OR
  const color = node.type === 'AND' ? 'text-blue-700' : 'text-orange-600';

  const addTerm = () => {
    onChange({ ...node, children: [...node.children, emptyTerm()] } as RuleNodeAnd | RuleNodeOr);
  };

  // Los grupos nacen con un término: un AND vacío dispararía con μ = 1 (el backend lo rechaza)
  const addGroup = (t: 'AND' | 'OR' | 'NOT') => {
    const newChild: RuleNode =
      t === 'NOT' ? { type: 'NOT', child: emptyTerm() } : { type: t, children: [emptyTerm()] };
    onChange({ ...node, children: [...node.children, newChild] } as RuleNodeAnd | RuleNodeOr);
  };
  const lastChild = node.children.length <= 1;

  return (
    <div
      style={{ marginLeft: indent }}
      className="rounded border border-dashed border-border p-2 space-y-2"
    >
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
          // biome-ignore lint/suspicious/noArrayIndexKey: Hijos del árbol de reglas sin id; el índice es su posición lógica dentro del nodo
          key={i}
          node={child}
          factors={factors}
          symbolicVars={symbolicVars}
          depth={0}
          onChange={(updated) => {
            const updated_children = [...node.children];
            updated_children[i] = updated;
            onChange({ ...node, children: updated_children } as RuleNodeAnd | RuleNodeOr);
          }}
          // No se permite vaciar un grupo: para quitar el último término se elimina el grupo
          onRemove={
            lastChild
              ? undefined
              : () => {
                  const updated_children = node.children.filter((_, idx) => idx !== i);
                  onChange({ ...node, children: updated_children } as RuleNodeAnd | RuleNodeOr);
                }
          }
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
