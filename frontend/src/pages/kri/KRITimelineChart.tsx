import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { KRIMeasurement, KRIStatus } from '../../types/index.js';

interface Props {
  history: KRIMeasurement[];
  greenMax: number;
  yellowMax: number;
  unit?: string | null;
}

const STATUS_HEX: Record<KRIStatus, string> = {
  GREEN: '#10b981',
  YELLOW: '#f59e0b',
  RED: '#ef4444',
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function KRITimelineChart({ history, greenMax, yellowMax, unit }: Props) {
  if (history.length === 0) {
    return (
      <div className="flex h-80 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
        Aún no hay mediciones registradas
      </div>
    );
  }

  // recharts pinta de izquierda a derecha ascendente — invertimos el orden
  const data = [...history]
    .sort((a, b) => new Date(a.calculatedAt).getTime() - new Date(b.calculatedAt).getTime())
    .map((m) => ({
      date: formatDate(m.calculatedAt),
      value: m.value,
      status: m.status,
      fill: STATUS_HEX[m.status],
    }));

  return (
    <div className="h-80 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 24, bottom: 8, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
          <XAxis dataKey="date" fontSize={12} stroke="currentColor" opacity={0.6} />
          <YAxis fontSize={12} stroke="currentColor" opacity={0.6} />
          <Tooltip
            contentStyle={{ fontSize: 12, borderRadius: 8 }}
            formatter={(value) => [`${value}${unit ? ` ${unit}` : ''}`, 'Valor']}
          />
          <ReferenceLine
            y={greenMax}
            stroke={STATUS_HEX.GREEN}
            strokeDasharray="4 4"
            label={{
              value: `Verde ≤ ${greenMax}`,
              position: 'insideTopRight',
              fill: STATUS_HEX.GREEN,
              fontSize: 11,
            }}
          />
          <ReferenceLine
            y={yellowMax}
            stroke={STATUS_HEX.YELLOW}
            strokeDasharray="4 4"
            label={{
              value: `Amarillo ≤ ${yellowMax}`,
              position: 'insideTopRight',
              fill: STATUS_HEX.YELLOW,
              fontSize: 11,
            }}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke="#1B3A5C"
            strokeWidth={2}
            dot={(props: {
              cx?: number;
              cy?: number;
              payload?: { fill?: string };
              index?: number;
            }) => {
              const { cx, cy, payload, index } = props;
              if (cx === undefined || cy === undefined) {
                return <circle key={`dot-${index ?? 0}`} r={0} />;
              }
              return (
                <circle
                  key={`dot-${index ?? 0}`}
                  cx={cx}
                  cy={cy}
                  r={5}
                  fill={payload?.fill ?? '#1B3A5C'}
                  stroke="#1B3A5C"
                  strokeWidth={1}
                />
              );
            }}
            activeDot={{ r: 7 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
