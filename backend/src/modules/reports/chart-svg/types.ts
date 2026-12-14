/**
 * Especificación de gráfico NEUTRAL (independiente de ECharts).
 * El frontend (recharts) y el backend (ECharts SSR) comparten esta forma vía el
 * catálogo de métricas, de modo que preview en pantalla y PDF rendericen lo mismo.
 */

export type ChartKind =
  | 'bar'
  | 'stackedBar'
  | 'line'
  | 'pie'
  | 'donut'
  | 'radar'
  | 'heatmap'
  | 'scatter'
  | 'gauge'
  | 'pareto'
  | 'funnel';

export interface ChartSeries {
  name: string;
  /** Valores alineados con `categories`, o pares {name,value} (pie/donut/funnel). */
  data: number[] | Array<{ name: string; value: number }>;
  color?: string;
  /** Colores por punto (bar/pie cuando cada categoría tiene su color). */
  itemColors?: string[];
}

export interface ChartSpec {
  kind: ChartKind;
  title?: string;
  width: number;
  height: number;
  /** Eje X (bar/line/stackedBar) o ejes del radar. */
  categories?: string[];
  series: ChartSeries[];
  palette?: string[];
  options?: {
    stacked?: boolean;
    max?: number;
    min?: number;
    showLegend?: boolean;
    valueFmt?: 'pct' | 'int' | 'float';
    horizontal?: boolean;
    /** Indicadores del radar: {name, max}. */
    radarIndicators?: Array<{ name: string; max: number }>;
    /** Heatmap: ejes y matriz de valores [yIndex][xIndex]. */
    heatmap?: { xLabels: string[]; yLabels: string[]; data: Array<[number, number, number]>; max?: number };
    /** Gauge: valor 0..max (default 1). */
    gaugeValue?: number;
  };
}
