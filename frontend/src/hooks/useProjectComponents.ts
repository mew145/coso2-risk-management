import { api } from '@lib/api';
import { toastError } from '@lib/toast';
import { useEffect, useState } from 'react';
import type {
  ApiResponse,
  PaginatedResult,
  QuestionnaireInstanceSummary,
  QuestionnaireTemplateDetail,
  QuestionnaireTemplateSummary,
} from '../types/index.js';

export interface ComponentOptionGroup {
  formCode: string;
  templateName: string;
  components: { id: string; name: string }[];
}

/**
 * Componentes COSO seleccionables para un proyecto (riesgos / KRI).
 *
 * - Con proyecto: componentes de los templates de las instancias de ese proyecto.
 * - Sin proyecto, o proyecto sin instancias: componentes de todos los templates
 *   activos, agrupados por nombre de template.
 *
 * Endpoints reales: GET /questionnaires/instances?projectId=,
 * GET /questionnaires/templates y GET /questionnaires/templates/:formCode.
 */
export function useProjectComponents(projectId?: string) {
  const [groups, setGroups] = useState<ComponentOptionGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [usingFallback, setUsingFallback] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        // formCode → nombre del template
        const codes = new Map<string, string>();

        if (projectId) {
          const { data } = await api.get<
            ApiResponse<PaginatedResult<QuestionnaireInstanceSummary>>
          >(`/questionnaires/instances?projectId=${projectId}&limit=100`);
          for (const ins of data.data?.items ?? [])
            codes.set(ins.template.formCode, ins.template.name);
        }

        const fallback = codes.size === 0;
        if (fallback) {
          const { data } = await api.get<ApiResponse<QuestionnaireTemplateSummary[]>>(
            '/questionnaires/templates',
          );
          for (const t of data.data ?? []) codes.set(t.formCode, t.name);
        }

        const details = await Promise.all(
          [...codes.keys()].map((code) =>
            api.get<ApiResponse<QuestionnaireTemplateDetail>>(
              `/questionnaires/templates/${encodeURIComponent(code)}`,
            ),
          ),
        );

        const result: ComponentOptionGroup[] = details
          .map((r) => r.data.data)
          .filter((d): d is QuestionnaireTemplateDetail => !!d)
          .map((d) => ({
            formCode: d.formCode,
            templateName: d.name,
            components: d.components.map((c) => ({ id: c.id, name: c.name })),
          }))
          .filter((g) => g.components.length > 0)
          .sort((a, b) => a.formCode.localeCompare(b.formCode));

        if (!cancelled) {
          setGroups(result);
          setUsingFallback(fallback);
        }
      } catch (err) {
        if (!cancelled) {
          setGroups([]);
          toastError(err, 'Error al cargar los componentes COSO');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  return { groups, loading, usingFallback };
}
