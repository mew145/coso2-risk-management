import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { cn } from '@lib/utils';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import type {
  ComponentFiringTrace,
  ComponentResult,
  ComponentUncertainty,
} from '../../types/index.js';
import { variableLabel } from './ruleVariables';

interface InferenceTraceProps {
  componentResults: ComponentResult[];
  firingTrace: ComponentFiringTrace[];
  uncertainty: Record<string, ComponentUncertainty>;
  warnings: string[];
}

const LINGUISTIC_COLORS: Record<string, string> = {
  Deficiente: 'bg-red-100 text-red-700 border-red-200',
  Aceptable: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  Satisfactorio: 'bg-emerald-100 text-emerald-700 border-emerald-200',
};

function MembershipBar({ label, value }: { label: string; value: number }) {
  const pct = Math.round(value * 100);
  const color =
    label === 'Deficiente'
      ? 'bg-red-400'
      : label === 'Aceptable'
        ? 'bg-yellow-400'
        : 'bg-emerald-400';
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
      <div className="flex-1 rounded-full bg-muted h-2 overflow-hidden">
        <div
          className={cn('h-2 rounded-full transition-all', color)}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-8 text-right font-mono">{value.toFixed(2)}</span>
    </div>
  );
}

function UncertaintyBadges({ unc }: { unc: ComponentUncertainty }) {
  return (
    <div className="flex gap-2 flex-wrap mt-2">
      <span className="text-xs rounded border px-2 py-0.5 bg-slate-50 text-slate-600">
        H: {unc.entropy.toFixed(3)}
      </span>
      <span className="text-xs rounded border px-2 py-0.5 bg-slate-50 text-slate-600">
        A: {unc.ambiguity.toFixed(3)}
      </span>
      <span className="text-xs rounded border px-2 py-0.5 bg-slate-50 text-slate-600">
        C: {(unc.confidence * 100).toFixed(1)}%
      </span>
    </div>
  );
}

function ComponentTrace({
  result,
  trace,
  unc,
}: {
  result: ComponentResult;
  trace: ComponentFiringTrace;
  unc?: ComponentUncertainty;
}) {
  const [open, setOpen] = useState(false);
  const hasRules = trace.rules.length > 0;

  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-4 py-3 text-left bg-muted/30 hover:bg-muted/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          {open ? (
            <ChevronDown className="size-4 shrink-0" />
          ) : (
            <ChevronRight className="size-4 shrink-0" />
          )}
          <span className="font-medium text-sm">{result.name}</span>
          <span
            className={cn(
              'text-xs rounded-full px-2 py-0.5 border',
              result.linguistic ? (LINGUISTIC_COLORS[result.linguistic] ?? '') : '',
            )}
          >
            {result.nivelCGR ?? result.linguistic ?? 'Sin datos'}
          </span>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span>
            {hasRules
              ? `${trace.rules.length} regla${trace.rules.length !== 1 ? 's' : ''} disparada${trace.rules.length !== 1 ? 's' : ''}`
              : 'sin reglas'}
          </span>
          <span className="font-mono">crisp={trace.defuzzedOutput.toFixed(3)}</span>
        </div>
      </button>

      {open && (
        <div className="px-4 py-3 space-y-4">
          {trace.warning && (
            <div className="rounded bg-orange-50 border border-orange-200 px-3 py-2 text-xs text-orange-700">
              ⚠ {trace.warning}
            </div>
          )}

          {/* Output memberships */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
              Membresías de salida
            </p>
            <div className="space-y-1">
              <MembershipBar label="Deficiente" value={trace.outputMemberships.Deficiente} />
              <MembershipBar label="Aceptable" value={trace.outputMemberships.Aceptable} />
              <MembershipBar label="Satisfactorio" value={trace.outputMemberships.Satisfactorio} />
            </div>
          </div>

          {/* Uncertainty */}
          {unc && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                Incertidumbre
              </p>
              <UncertaintyBadges unc={unc} />
            </div>
          )}

          {/* Fired rules */}
          {hasRules && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Reglas disparadas
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b">
                      <th className="py-1.5 text-left font-medium text-muted-foreground">Regla</th>
                      <th className="py-1.5 text-left font-medium text-muted-foreground">
                        μ antecedente
                      </th>
                      <th className="py-1.5 text-left font-medium text-muted-foreground">
                        Consecuente
                      </th>
                      <th className="py-1.5 text-right font-medium text-muted-foreground">
                        Contribución
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {trace.rules.map((rule) => (
                      <tr key={rule.ruleId} className="hover:bg-muted/20">
                        <td
                          className="py-1.5 font-mono text-muted-foreground"
                          title={rule.source ?? undefined}
                        >
                          {rule.code ?? `${rule.ruleId.slice(0, 8)}…`}
                          {rule.source && (
                            <span className="block font-sans text-[10px] leading-tight text-muted-foreground/80 max-w-xs whitespace-normal">
                              {rule.source}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 font-mono">{rule.antecedentMu.toFixed(3)}</td>
                        <td className="py-1.5">
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 border text-xs',
                              LINGUISTIC_COLORS[rule.consequent] ?? '',
                            )}
                          >
                            {rule.consequent}
                          </span>
                        </td>
                        <td className="py-1.5 text-right font-mono">
                          {rule.contribution.toFixed(3)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Antecedent breakdown for first rule */}
              {trace.rules[0] && trace.rules[0].antecedentBreakdown.length > 0 && (
                <details className="mt-2">
                  <summary className="text-xs text-[#1B3A5C] underline cursor-pointer">
                    Ver desglose de antecedentes (primera regla)
                  </summary>
                  <div className="mt-2 space-y-1">
                    {trace.rules[0].antecedentBreakdown.map((bd, i) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: Lista de solo lectura sin id estable; no se reordena ni mantiene estado por ítem
                      <div key={i} className="flex gap-2 text-xs">
                        <span className="font-mono text-muted-foreground w-32 shrink-0 truncate">
                          {variableLabel(bd.factorId)}
                        </span>
                        <span>es</span>
                        {bd.hedge && <span className="italic">{bd.hedge}</span>}
                        <span
                          className={cn(
                            'rounded px-1 border',
                            LINGUISTIC_COLORS[bd.linguisticValue] ?? '',
                          )}
                        >
                          {bd.linguisticValue}
                        </span>
                        <span className="ml-auto font-mono">μ={bd.mu.toFixed(3)}</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function InferenceTrace({
  componentResults,
  firingTrace,
  uncertainty,
  warnings,
}: InferenceTraceProps) {
  const traceByComponent = new Map(firingTrace.map((t) => [t.componentId, t]));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between rounded-t-lg bg-[#1B3A5C] py-4">
        <CardTitle className="text-base text-white">Trazabilidad de Inferencia</CardTitle>
        <span className="text-xs text-white/70 font-mono">motor v2 — Mamdani</span>
      </CardHeader>
      <CardContent className="p-4 space-y-3">
        {warnings.length > 0 && (
          <div className="rounded bg-orange-50 border border-orange-200 p-3 text-xs text-orange-700 space-y-1">
            {warnings.map((w, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Lista de solo lectura sin id estable; no se reordena ni mantiene estado por ítem
              <p key={i}>⚠ {w}</p>
            ))}
          </div>
        )}
        {componentResults.map((cr) => {
          const trace = traceByComponent.get(cr.componentId);
          if (!trace) return null;
          return (
            <ComponentTrace
              key={cr.componentId}
              result={cr}
              trace={trace}
              unc={uncertainty[cr.componentId]}
            />
          );
        })}
      </CardContent>
    </Card>
  );
}
