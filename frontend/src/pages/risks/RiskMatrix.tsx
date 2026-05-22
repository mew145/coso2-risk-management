import type { RiskLevel, RiskMatrixCell } from '../../types/index.js';

const LEVEL_COLOR: Record<RiskLevel, { bg: string; text: string }> = {
  BAJO: { bg: 'bg-green-200 dark:bg-green-900/40', text: 'text-green-900 dark:text-green-200' },
  MEDIO: { bg: 'bg-yellow-200 dark:bg-yellow-900/40', text: 'text-yellow-900 dark:text-yellow-200' },
  ALTO: { bg: 'bg-orange-300 dark:bg-orange-900/50', text: 'text-orange-950 dark:text-orange-100' },
  CRITICO: { bg: 'bg-red-400 dark:bg-red-900/60', text: 'text-red-950 dark:text-red-100' },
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

  // Rows: probability 5 at top, 1 at bottom. Columns: impact 1..5 left to right.
  const probabilities = [5, 4, 3, 2, 1];
  const impacts = [1, 2, 3, 4, 5];

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>Eje Y: Probabilidad · Eje X: Impacto</span>
        <div className="flex items-center gap-3">
          <LegendDot level="BAJO" />
          <LegendDot level="MEDIO" />
          <LegendDot level="ALTO" />
          <LegendDot level="CRITICO" />
        </div>
      </div>
      <div className="inline-block overflow-x-auto">
        <div className="grid" style={{ gridTemplateColumns: 'auto repeat(5, minmax(56px, 1fr))' }}>
          {/* Header row */}
          <div />
          {impacts.map((i) => (
            <div key={`h-${i}`} className="px-2 py-1 text-center text-xs font-medium text-muted-foreground">
              {i}
            </div>
          ))}

          {/* Rows */}
          {probabilities.map((p) => (
            <Row key={p} probability={p} impacts={impacts} countAt={countAt} onCellClick={onCellClick} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Row({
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
      <div className="flex items-center justify-center px-2 py-1 text-xs font-medium text-muted-foreground">
        {probability}
      </div>
      {impacts.map((i) => {
        const level = computeLevel(probability, i);
        const color = LEVEL_COLOR[level];
        const count = countAt(probability, i);
        return (
          <button
            type="button"
            key={`${probability}-${i}`}
            onClick={() => onCellClick?.(probability, i)}
            className={`m-0.5 flex h-14 w-full items-center justify-center rounded-md border border-black/5 dark:border-white/5 transition-transform hover:scale-[1.03] ${color.bg}`}
            title={`P=${probability} · I=${i} · ${level} · ${count} riesgos`}
          >
            <span className={`text-sm font-semibold ${color.text}`}>
              {count > 0 ? count : ''}
            </span>
          </button>
        );
      })}
    </>
  );
}

function LegendDot({ level }: { level: RiskLevel }) {
  const color = LEVEL_COLOR[level];
  return (
    <span className="flex items-center gap-1">
      <span className={`inline-block size-3 rounded-sm ${color.bg}`} />
      <span>{level}</span>
    </span>
  );
}
