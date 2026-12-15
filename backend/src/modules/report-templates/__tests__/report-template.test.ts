import { describe, it, expect } from 'vitest';
import { reportTemplateService } from '../report-template.service.js';
import { CreateReportTemplateDto } from '../report-template.dto.js';
import { getMetric, listMetrics } from '../metric-catalog.js';

describe('metric-catalog', () => {
  it('expone un catálogo no vacío con claves válidas', () => {
    const list = listMetrics();
    expect(list.length).toBeGreaterThanOrEqual(10);
    for (const m of list) expect(getMetric(m.key)).toBeDefined();
  });

  it('catalog() del servicio coincide con listMetrics', () => {
    expect(reportTemplateService.catalog().length).toBe(listMetrics().length);
  });
});

describe('CreateReportTemplateDto', () => {
  it('rechaza un widget con metricKey desconocido', () => {
    const r = CreateReportTemplateDto.safeParse({
      name: 'Mi reporte',
      layout: [{ id: 'w1', type: 'bar', metricKey: 'no.existe', grid: { x: 0, y: 0, w: 6, h: 4 } }],
    });
    expect(r.success).toBe(false);
  });

  it('acepta un widget con metricKey válido', () => {
    const r = CreateReportTemplateDto.safeParse({
      name: 'Mi reporte',
      layout: [{ id: 'w1', type: 'bar', metricKey: 'cgr.cpoByComponent', grid: { x: 0, y: 0, w: 6, h: 4 } }],
    });
    expect(r.success).toBe(true);
  });
});
