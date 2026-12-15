import type { ChartSpec, ChartSeries } from './types.js';
import { BRAND, CATEGORICAL } from './palette.js';

const FONT = 'DejaVuSans';

function fmt(v: number, kind?: 'pct' | 'int' | 'float'): string {
  if (kind === 'pct') return `${Math.round(v * 100)}%`;
  if (kind === 'float') return v.toFixed(2);
  return String(Math.round(v));
}

function asPairs(s: ChartSeries): Array<{ name: string; value: number }> {
  if (s.data.length === 0) return [];
  if (typeof s.data[0] === 'number') return [];
  return s.data as Array<{ name: string; value: number }>;
}
function asNums(s: ChartSeries): number[] {
  if (s.data.length === 0) return [];
  if (typeof s.data[0] === 'number') return s.data as number[];
  return (s.data as Array<{ value: number }>).map((d) => d.value);
}

const baseText = { fontFamily: FONT, color: BRAND.text } as const;

/** Mapea ChartSpec (neutral) → option de ECharts. Sin animación, sin tooltip (SSR). */
export function buildOption(spec: ChartSpec): Record<string, unknown> {
  const palette = spec.palette ?? CATEGORICAL;
  const common: Record<string, unknown> = {
    animation: false,
    backgroundColor: 'transparent',
    color: palette,
    textStyle: baseText,
    title: spec.title
      ? { text: spec.title, left: 'center', top: 4, textStyle: { ...baseText, fontSize: 13, color: BRAND.navy } }
      : undefined,
  };
  const valueFmt = spec.options?.valueFmt;

  switch (spec.kind) {
    case 'bar':
    case 'stackedBar': {
      const horizontal = spec.options?.horizontal;
      const catAxis = { type: 'category', data: spec.categories ?? [], axisLabel: { ...baseText, fontSize: 10 }, axisLine: { lineStyle: { color: BRAND.grid } } };
      const valAxis = { type: 'value', max: spec.options?.max, axisLabel: { ...baseText, fontSize: 10, formatter: (v: number) => fmt(v, valueFmt) }, splitLine: { lineStyle: { color: BRAND.grid } } };
      return {
        ...common,
        grid: { left: horizontal ? 120 : 48, right: 24, top: spec.title ? 56 : 28, bottom: 56, containLabel: true },
        legend: spec.options?.showLegend ? { bottom: 0, textStyle: baseText } : undefined,
        xAxis: horizontal ? valAxis : catAxis,
        yAxis: horizontal ? catAxis : valAxis,
        series: spec.series.map((s) => ({
          name: s.name,
          type: 'bar',
          stack: spec.kind === 'stackedBar' ? 'total' : undefined,
          data: asNums(s).map((v, i) => ({ value: v, itemStyle: { color: s.itemColors?.[i] ?? s.color } })),
          label: { show: !spec.options?.showLegend && spec.series.length === 1, position: horizontal ? 'right' : 'top', formatter: (p: { value: number }) => fmt(p.value, valueFmt), ...baseText, fontSize: 9 },
          barMaxWidth: 38,
        })),
      };
    }
    case 'line': {
      return {
        ...common,
        grid: { left: 48, right: 24, top: spec.title ? 56 : 28, bottom: 48, containLabel: true },
        legend: spec.options?.showLegend ? { bottom: 0, textStyle: baseText } : undefined,
        xAxis: { type: 'category', boundaryGap: false, data: spec.categories ?? [], axisLabel: { ...baseText, fontSize: 10 }, axisLine: { lineStyle: { color: BRAND.grid } } },
        yAxis: { type: 'value', max: spec.options?.max, min: spec.options?.min, axisLabel: { ...baseText, fontSize: 10, formatter: (v: number) => fmt(v, valueFmt) }, splitLine: { lineStyle: { color: BRAND.grid } } },
        series: spec.series.map((s, i) => ({
          name: s.name, type: 'line', smooth: true, symbol: 'circle', symbolSize: 6,
          data: asNums(s), lineStyle: { width: 2.5, color: s.color ?? palette[i % palette.length] },
          itemStyle: { color: s.color ?? palette[i % palette.length] },
          areaStyle: spec.series.length === 1 ? { opacity: 0.08 } : undefined,
        })),
      };
    }
    case 'pie':
    case 'donut': {
      const s = spec.series[0];
      const pairs = s ? asPairs(s) : [];
      return {
        ...common,
        legend: { bottom: 0, textStyle: baseText },
        series: [{
          type: 'pie',
          radius: spec.kind === 'donut' ? ['45%', '70%'] : '68%',
          center: ['50%', spec.title ? '52%' : '46%'],
          data: pairs.map((p, i) => ({ name: p.name, value: p.value, itemStyle: { color: s?.itemColors?.[i] ?? palette[i % palette.length] } })),
          label: { ...baseText, fontSize: 10, formatter: '{b}: {c}' },
          labelLine: { length: 8, length2: 8 },
        }],
      };
    }
    case 'radar': {
      const indicators = spec.options?.radarIndicators ?? (spec.categories ?? []).map((name) => ({ name, max: spec.options?.max ?? 1 }));
      return {
        ...common,
        radar: { indicator: indicators, axisName: { ...baseText, fontSize: 9 }, splitLine: { lineStyle: { color: BRAND.grid } }, splitArea: { areaStyle: { color: ['#fff', '#F8FAFC'] } }, axisLine: { lineStyle: { color: BRAND.grid } } },
        legend: spec.series.length > 1 ? { bottom: 0, textStyle: baseText } : undefined,
        series: [{
          type: 'radar',
          data: spec.series.map((s, i) => ({ name: s.name, value: asNums(s), areaStyle: { opacity: 0.12 }, lineStyle: { color: s.color ?? palette[i % palette.length] }, itemStyle: { color: s.color ?? palette[i % palette.length] } })),
        }],
      };
    }
    case 'heatmap': {
      const h = spec.options?.heatmap;
      return {
        ...common,
        grid: { left: 80, right: 24, top: spec.title ? 56 : 28, bottom: 60, containLabel: true },
        xAxis: { type: 'category', data: h?.xLabels ?? [], axisLabel: { ...baseText, fontSize: 9, interval: 0, rotate: 20 }, splitArea: { show: true } },
        yAxis: { type: 'category', data: h?.yLabels ?? [], axisLabel: { ...baseText, fontSize: 9 }, splitArea: { show: true } },
        visualMap: { min: 0, max: h?.max ?? 10, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: ['#F8FAFC', BRAND.yellow, BRAND.red] }, textStyle: baseText },
        series: [{ type: 'heatmap', data: h?.data ?? [], label: { show: true, ...baseText, fontSize: 9 } }],
      };
    }
    case 'gauge': {
      const v = spec.options?.gaugeValue ?? 0;
      const max = spec.options?.max ?? 1;
      return {
        ...common,
        series: [{
          type: 'gauge', min: 0, max, radius: '90%', center: ['50%', '58%'],
          startAngle: 200, endAngle: -20,
          axisLine: { lineStyle: { width: 14, color: [[0.34, BRAND.red], [0.67, BRAND.yellow], [1, BRAND.green]] } },
          pointer: { itemStyle: { color: BRAND.navy } },
          axisTick: { show: false }, splitLine: { length: 10, lineStyle: { color: '#fff', width: 2 } },
          axisLabel: { ...baseText, fontSize: 9, distance: -14, formatter: (val: number) => fmt(val, valueFmt) },
          detail: { valueAnimation: false, formatter: (val: number) => fmt(val, valueFmt ?? 'float'), ...baseText, fontSize: 22, color: BRAND.navy, offsetCenter: [0, '40%'] },
          data: [{ value: v }],
        }],
      };
    }
    case 'pareto': {
      // barras descendentes + línea de % acumulado
      const s = spec.series[0];
      const pairs = s ? asPairs(s).slice().sort((a, b) => b.value - a.value) : [];
      const total = pairs.reduce((acc, p) => acc + p.value, 0) || 1;
      let cum = 0;
      const cumPct = pairs.map((p) => { cum += p.value; return Math.round((cum / total) * 100); });
      return {
        ...common,
        grid: { left: 48, right: 48, top: spec.title ? 56 : 28, bottom: 70, containLabel: true },
        xAxis: { type: 'category', data: pairs.map((p) => p.name), axisLabel: { ...baseText, fontSize: 9, interval: 0, rotate: 25 } },
        yAxis: [
          { type: 'value', axisLabel: { ...baseText, fontSize: 10 }, splitLine: { lineStyle: { color: BRAND.grid } } },
          { type: 'value', max: 100, axisLabel: { ...baseText, fontSize: 10, formatter: '{value}%' }, splitLine: { show: false } },
        ],
        series: [
          { type: 'bar', data: pairs.map((p) => p.value), itemStyle: { color: BRAND.navy }, barMaxWidth: 34 },
          { type: 'line', yAxisIndex: 1, data: cumPct, smooth: false, symbol: 'circle', symbolSize: 5, lineStyle: { color: BRAND.gold, width: 2 }, itemStyle: { color: BRAND.gold } },
        ],
      };
    }
    case 'funnel': {
      const s = spec.series[0];
      const pairs = s ? asPairs(s) : [];
      return {
        ...common,
        series: [{
          type: 'funnel', left: '10%', right: '10%', top: spec.title ? 50 : 20, bottom: 20,
          sort: 'none', gap: 2, minSize: '20%',
          label: { ...baseText, fontSize: 10, position: 'inside', formatter: '{b}' },
          data: pairs.map((p, i) => ({ name: p.name, value: p.value, itemStyle: { color: s?.itemColors?.[i] ?? palette[i % palette.length] } })),
        }],
      };
    }
    case 'scatter': {
      return {
        ...common,
        grid: { left: 48, right: 24, top: spec.title ? 56 : 28, bottom: 48, containLabel: true },
        xAxis: { type: 'value', axisLabel: { ...baseText, fontSize: 10 }, splitLine: { lineStyle: { color: BRAND.grid } } },
        yAxis: { type: 'value', axisLabel: { ...baseText, fontSize: 10 }, splitLine: { lineStyle: { color: BRAND.grid } } },
        series: spec.series.map((s, i) => ({ name: s.name, type: 'scatter', symbolSize: 10, data: asNums(s), itemStyle: { color: s.color ?? palette[i % palette.length] } })),
      };
    }
    default:
      return common;
  }
}
