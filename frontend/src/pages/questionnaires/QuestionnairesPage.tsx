import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import type { ApiResponse, QuestionnaireTemplateSummary } from '../../types/index.js';

export default function QuestionnairesPage() {
  const [tp, setTp] = useState<QuestionnaireTemplateSummary[]>([]);
  const [ld, setLd] = useState(true);
  const [er, setEr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLd(true); setEr(null);
      try {
        const { data } = await api.get<ApiResponse<QuestionnaireTemplateSummary[]>>('/questionnaires/templates');
        if (data.success && data.data) setTp(data.data);
      } catch { setEr('Error al cargar cuestionarios'); }
      finally { setLd(false); }
    })();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Cuestionarios</h1>
          <p className="text-sm text-muted-foreground">Catalogo de formularios COSO II ({tp.length} disponibles)</p>
        </div>
        <Link to="/questionnaires/instances"><Button variant="outline">Ver Instancias</Button></Link>
      </div>
      {er && <ErrorMessage message={er} />}
      {ld ? <div className="flex items-center justify-center py-12"><LoadingSpinner size="lg" /></div>
        : tp.length === 0 ? <Card><CardContent className="py-12 text-center text-muted-foreground">No hay cuestionarios disponibles</CardContent></Card>
        : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tp.map(t => (
            <Link key={t.id} to={`/questionnaires/${t.formCode}`} className="block">
              <Card className="h-full transition-colors hover:border-[#1B3A5C] dark:hover:border-[#E8A838]">
                <CardContent className="p-6 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="rounded-lg bg-[#1B3A5C]/10 p-2 dark:bg-[#E8A838]/10">
                      <FileText className="size-5 text-[#1B3A5C] dark:text-[#E8A838]" />
                    </div>
                    <div>
                      <div className="text-xl font-bold text-[#1B3A5C] dark:text-[#E8A838]">{t.formCode}</div>
                      <h3 className="mt-1 text-sm font-semibold leading-tight">{t.name}</h3>
                    </div>
                  </div>
                  {t.description && <p className="text-xs text-muted-foreground line-clamp-2">{t.description}</p>}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t.stats.components} componentes</span>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t.stats.factors} factores</span>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t.stats.questions} preguntas</span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>}
    </div>
  );
}
