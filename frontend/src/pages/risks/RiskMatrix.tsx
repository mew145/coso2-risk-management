import type { RiskLevel, RiskMatrixCell } from '../../types/index.js';

// Color sólido por nivel (mismo en ambos temas → sin colores turbios en dark).
const LEVEL_HEX: Record<RiskLevel, string> = {
  BAJO: '#16a34a', // green-600
  MEDIO: '#f59e0b', // amber-500
  ALTO: '#f97316', // orange-500
  CRITICO: '#dc2626', // red-600
};

const LEVEL_LABEL: Record<RiskLevel, string> = {
  BAJO: 'Bajo',
  MEDIO: 'Medio',
  ALTO: 'Alto',
  CRITICO: 'Crítico',
};

function computeLevel(probability: number, impact: number): RiskLevel {
  const score = probability * impact;
  if (score >= 20) return 'CRITICO';
  if (score >= 12) return 'ALTO';
  if (score >= 6) return 'MEDIO';
  return 'BAJO';
}

interface Props {
  cells?: RiskMatrixCell[];
  onCellClick?: (probability: number, impact: number) => void;
}

export function RiskMatrix({ cells = [], onCellClick }: Props) {
  const countAt = (p: number, i: number) =>
    cells.find((c) => c.probability === p && c.impact === i)?.count ?? 0;

  // Filas: probabilidad 5 arriba → 1 abajo. Columnas: impacto 1..5 izq→der.
  const probabilities = [5, 4, 3, 2, 1];
  const impacts = [1, 2, 3, 4, 5];

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ds-fg-muted)]">
        <span>Eje Y: Probabilidad · Eje X: Impacto</span>
        <div className="flex items-center gap-3">
          {(['BAJO', 'MEDIO', 'ALTO', 'CRITICO'] as RiskLevel[]).map((l) => (
            <span key={l} className="flex items-center gap-1.5">
              <span
                className="inline-block size-3 rounded-[3px]"
                style={{ background: LEVEL_HEX[l] }}
              />
              {LEVEL_LABEL[l]}
            </span>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        {/* Etiqueta eje Y */}
        <div className="flex items-center justify-center">
          <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--ds-fg-subtle)] [writing-mode:vertical-rl] rotate-180">
            Probabilidad
          </span>
        </div>

        <div className="flex-1">
          {/* Grid celdas */}
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: 'auto repeat(5, minmax(0, 1fr))' }}
          >
            {probabilities.map((p) => (
              <RowCells
                key={p}
                probability={p}
                impacts={impacts}
                countAt={countAt}
                onCellClick={onCellClick}
              />
            ))}
            {/* Fila de ejes X (números de impacto) */}
            <div />
            {impacts.map((i) => (
              <div
                key={`x-${i}`}
                className="pt-1 text-center text-[11px] font-medium text-[var(--ds-fg-muted)]"
              >
                {i}
              </div>
            ))}
          </div>
          <div className="mt-1 text-center text-[10px] font-medium uppercase tracking-wider text-[var(--ds-fg-subtle)]">
            Impacto
          </div>
        </div>
      </div>
    </div>
  );
}

function RowCells({
  probability,
  impacts,
  countAt,
  onCellClick,
}: {
  probability: number;
  impacts: number[];
  countAt: (p: number, i: number) => number;
  onCellClick?: (p: number, i: number) => void;
}) {
  return (
    <>
      <div className="flex items-center justify-center pr-1 text-[11px] font-medium text-[var(--ds-fg-muted)]">
        {probability}
      </div>
      {impacts.map((i) => {
        const level = computeLevel(probability, i);
        const hex = LEVEL_HEX[level];
        const count = countAt(probability, i);
        const filled = count > 0;
        return (
          <button
            type="button"
            key={`${probability}-${i}`}
            onClick={() => onCellClick?.(probability, i)}
            // Vacías: tinte tenue del nivel · pobladas: color sólido + número.
            className="relative flex aspect-square w-full items-center justify-center rounded-md transition-all hover:z-10 hover:scale-[1.04] hover:ring-2 hover:ring-white/40"
            style={{
              background: filled ? hex : `${hex}22`,
              boxShadow: filled ? 'inset 0 0 0 1px rgba(255,255,255,0.12)' : 'none',
            }}
            title={`P=${probability} · I=${i} · ${LEVEL_LABEL[level]} · ${count} riesgo${count !== 1 ? 's' : ''}`}
          >
            {filled && (
              <span className="text-[15px] font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.3)] tabular-nums">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}
