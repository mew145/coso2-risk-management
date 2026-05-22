import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import type { ApiResponse, FactorResult, SensitivityResult } from '../../types/index.js';

interface SensitivityWidgetProps {
  instanceId: string;
  factorResults: FactorResult[];
}

const DELTA_OPTIONS = [-0.2, -0.1, -0.05, 0.05, 0.1, 0.2] as const;

export function SensitivityWidget({ instanceId, factorResults }: SensitivityWidgetProps) {
  const [selectedFactorId, setSelectedFactorId] = useState('');
  const [selectedDelta, setSelectedDelta] = useState<number>(0.1);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SensitivityResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const leafFactors = factorResults.filter((fr) => fr.isLeaf && fr.score !== null);

  const run = async () => {
    if (!selectedFactorId) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const { data } = await api.post<ApiResponse<SensitivityResult>>(
        `/expert/instances/${instanceId}/sensitivity`,
        { factorId: selectedFactorId, delta: selectedDelta },
      );
      if (data.success && data.data) setResult(data.data);
    } catch {
      setError('Error al calcular sensibilidad.');
    } finally {
      setLoading(false);
    }
  };

  const deltaColor = result
    ? result.deltaDefuzzed > 0.01 ? 'text-emerald-600' : result.deltaDefuzzed < -0.01 ? 'text-red-600' : 'text-muted-foreground'
    : '';

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between rounded-t-lg bg-[#1B3A5C] py-4">
        <CardTitle className="text-base text-white">Análisis de Sensibilidad</CardTitle>
      </CardHeader>
      <CardContent className="p-4 space-y-4">
        <p className="text-xs text-muted-foreground">
          Simula cómo cambiaría el score difuso de un componente si el puntaje de un factor cambia por Δ.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Factor (hoja)</label>
            <select
              value={selectedFactorId}
              onChange={(e) => { setSelectedFactorId(e.target.value); setResult(null); }}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">Seleccionar factor…</option>
              {leafFactors.map((fr) => (
                <option key={fr.factorId} value={fr.factorId}>
                  {fr.name}{fr.code ? ` (${fr.code})` : ''} — score actual: {fr.score?.toFixed(2)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Delta (Δ)</label>
            <select
              value={selectedDelta}
              onChange={(e) => { setSelectedDelta(Number(e.target.value)); setResult(null); }}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {DELTA_OPTIONS.map((d) => (
                <option key={d} value={d}>{d > 0 ? '+' : ''}{d}</option>
              ))}
            </select>
          </div>
        </div>

        <Button
          onClick={run}
          disabled={!selectedFactorId || loading}
          className="bg-[#E8A838] text-white hover:bg-[#d4952a]"
          size="sm"
        >
          {loading ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
          Calcular
        </Button>

        {error && <p className="text-xs text-red-600">{error}</p>}

        {result && (
          <div className="rounded-lg border border-border p-3 space-y-2">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded bg-muted/40 p-2">
                <p className="text-muted-foreground">Score base</p>
                <p className="font-mono font-semibold">{result.baseScore.toFixed(3)}</p>
              </div>
              <div className="rounded bg-muted/40 p-2">
                <p className="text-muted-foreground">Score hipotético</p>
                <p className="font-mono font-semibold">{result.hypotheticalScore.toFixed(3)}</p>
              </div>
              <div className="rounded bg-muted/40 p-2">
                <p className="text-muted-foreground">Crisp base</p>
                <p className="font-mono font-semibold">{result.baseDefuzzed.toFixed(3)}</p>
              </div>
              <div className="rounded bg-muted/40 p-2">
                <p className="text-muted-foreground">Crisp hipotético</p>
                <p className="font-mono font-semibold">{result.hypotheticalDefuzzed.toFixed(3)}</p>
              </div>
            </div>
            <div className="rounded border border-border p-2 text-center">
              <p className="text-xs text-muted-foreground">Cambio en crisp del componente</p>
              <p className={`text-lg font-bold font-mono ${deltaColor}`}>
                {result.deltaDefuzzed > 0 ? '+' : ''}{result.deltaDefuzzed.toFixed(4)}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
