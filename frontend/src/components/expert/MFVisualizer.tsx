// SVG visualization of membership functions over [0,1]

interface MFDef {
  type: string;
  params: number[];
}

function applyMF(type: string, x: number, params: number[]): number {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  switch (type) {
    case 'triangular': {
      const [a, b, c] = params;
      if (x <= a! || x >= c!) return 0;
      const left = b === a ? 1 : (x - a!) / (b! - a!);
      const right = c === b ? 1 : (c! - x) / (c! - b!);
      return clamp(Math.min(left, right));
    }
    case 'trapezoidal': {
      const [a, b, c, d] = params;
      if (x <= a! || x >= d!) return 0;
      if (x >= b! && x <= c!) return 1;
      if (x < b!) return b === a ? 1 : (x - a!) / (b! - a!);
      return d === c ? 1 : (d! - x) / (d! - c!);
    }
    case 'gaussian': {
      const [c, sigma] = params;
      if (!sigma) return x === c ? 1 : 0;
      return Math.exp(-0.5 * ((x - c!) / sigma) ** 2);
    }
    default:
      return 0;
  }
}

const COLORS: Record<string, string> = {
  Deficiente: '#ef4444',
  Aceptable: '#f59e0b',
  Satisfactorio: '#10b981',
};

interface MFVisualizerProps {
  mfs: Array<{ name: string } & MFDef>;
  width?: number;
  height?: number;
}

export function MFVisualizer({ mfs, width = 300, height = 80 }: MFVisualizerProps) {
  const STEPS = 100;
  const PAD = 4;
  const w = width - PAD * 2;
  const h = height - PAD * 2;

  const paths = mfs.map(({ name, type, params }) => {
    const pts = Array.from({ length: STEPS + 1 }, (_, i) => {
      const x = i / STEPS;
      const mu = applyMF(type, x, params);
      const sx = PAD + x * w;
      const sy = PAD + (1 - mu) * h;
      return `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
    });
    return { name, path: pts.join(' '), color: COLORS[name] ?? '#888' };
  });

  return (
    <svg
      width={width}
      height={height}
      className="rounded border bg-slate-50"
      role="img"
      aria-label="Funciones de pertenencia"
    >
      {/* axes */}
      <line x1={PAD} y1={PAD} x2={PAD} y2={PAD + h} stroke="#d1d5db" strokeWidth={1} />
      <line x1={PAD} y1={PAD + h} x2={PAD + w} y2={PAD + h} stroke="#d1d5db" strokeWidth={1} />
      {paths.map(({ name, path, color }) => (
        <path
          key={name}
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
