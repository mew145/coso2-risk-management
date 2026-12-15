import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock del cliente API antes de importar el componente
vi.mock('@lib/api', () => ({
  api: { get: vi.fn() },
}));

import { CGRDashboardPanel } from '@components/cgr/CGRDashboardPanel';
import { api } from '@lib/api';

const mockGet = vi.mocked(api.get);

const sampleData = {
  projectId: 'p1',
  projectName: 'Proyecto Demo',
  cpoProject: 0.5562,
  nivelProject: 'EFICAZ_CON_SALVEDADES' as const,
  instancesEvaluated: 5,
  instancesTotal: 5,
  perInstance: [
    { instanceId: 'i1', formCode: 'F-6209', name: 'Ambiente', cpoSystem: 0.78, nivel: 'EFICAZ' },
    { instanceId: 'i2', formCode: 'F-6210', name: 'Riesgos', cpoSystem: 0.2, nivel: 'INEFICAZ' },
  ],
  deficiencies: {
    total: 53,
    significatividad: { MUY_SIGNIFICATIVAS: 4, SIGNIFICATIVAS: 45, NO_SIGNIFICATIVAS: 4 },
    tipoDeficiencia: {
      CONTROL_INEXISTENTE: 53,
      CONTROL_NO_DISENADO: 0,
      CONTROL_MAL_APLICADO: 0,
      NINGUNA: 0,
    },
  },
  reportStage: 'EVALUACION_COMPLETA',
  samplingCount: 4,
};

function resolveWith(data: unknown) {
  mockGet.mockResolvedValue({ data: { success: true, data } } as never);
}

describe('<CGRDashboardPanel />', () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it('llama al endpoint CGR del proyecto', async () => {
    resolveWith(sampleData);
    render(<CGRDashboardPanel projectId="p1" />);
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/dashboard/p1/cgr'));
  });

  it('muestra CPO, nivel y conteos cuando hay datos', async () => {
    resolveWith(sampleData);
    render(<CGRDashboardPanel projectId="p1" />);

    expect(await screen.findByText('0.5562')).toBeInTheDocument();
    expect(screen.getByText(/eficaz con salvedades/i)).toBeInTheDocument();
    // Conteos (pueden repetirse en distintas secciones → getAllByText)
    expect(screen.getAllByText('53').length).toBeGreaterThan(0); // total deficiencias
    expect(screen.getAllByText('45').length).toBeGreaterThan(0); // significativas
    expect(screen.getAllByText('4').length).toBeGreaterThan(0); // muestreos / muy sig
    // CPO por instancia
    expect(screen.getByText(/F-6209/)).toBeInTheDocument();
    expect(screen.getByText(/F-6210/)).toBeInTheDocument();
  });

  it('muestra guion en CPO cuando no hay evaluación', async () => {
    resolveWith({
      ...sampleData,
      cpoProject: null,
      nivelProject: 'NO_EVALUADO',
      instancesEvaluated: 0,
      perInstance: [],
      deficiencies: {
        total: 0,
        significatividad: { MUY_SIGNIFICATIVAS: 0, SIGNIFICATIVAS: 0, NO_SIGNIFICATIVAS: 0 },
        tipoDeficiencia: {},
      },
      samplingCount: 0,
    });
    render(<CGRDashboardPanel projectId="p1" />);
    expect(await screen.findByText('—')).toBeInTheDocument();
    expect(screen.getByText(/no evaluado/i)).toBeInTheDocument();
  });

  it('muestra error si el fetch falla', async () => {
    mockGet.mockRejectedValue(new Error('boom'));
    render(<CGRDashboardPanel projectId="p1" />);
    expect(await screen.findByText(/error al cargar el panel cgr/i)).toBeInTheDocument();
  });
});
