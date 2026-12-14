interface KriGaugeProps {
  value: number;
  greenThreshold: number;
  yellowThreshold: number;
  redThreshold: number;
  status: 'GREEN' | 'YELLOW' | 'RED';
}

export function KriGauge({
  value,
  greenThreshold,
  yellowThreshold,
  redThreshold,
  status,
}: KriGaugeProps) {
  const total = redThreshold;
  if (total <= 0) return null;

  const gPct = Math.min(100, (greenThreshold / total) * 100);
  const yPct = Math.min(100, ((yellowThreshold - greenThreshold) / total) * 100);
  const rPct = Math.max(0, 100 - gPct - yPct);
  const needlePct = Math.min(100, (value / total) * 100);

  const needleColor =
    status === 'RED'
      ? 'var(--color-status-red, #ef4444)'
      : status === 'YELLOW'
        ? 'var(--color-status-yellow, #f59e0b)'
        : 'var(--color-status-green, #10b981)';

  return (
    <div className="relative h-2 w-full min-w-[120px] overflow-visible rounded-full bg-[var(--ds-bg-sunken)]">
      {/* Zones */}
      <div className="absolute inset-0 flex overflow-hidden rounded-full">
        <div className="kri-zone-green h-full" style={{ width: `${gPct}%` }} />
        <div className="kri-zone-yellow h-full" style={{ width: `${yPct}%` }} />
        <div className="kri-zone-red h-full" style={{ width: `${rPct}%` }} />
      </div>
      {/* Needle */}
      <div
        className="absolute top-[-3px] bottom-[-3px] w-0.5 rounded-sm"
        style={{ left: `${needlePct}%`, background: needleColor, transform: 'translateX(-50%)' }}
      />
    </div>
  );
}
