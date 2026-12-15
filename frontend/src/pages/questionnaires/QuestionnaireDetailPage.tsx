import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { api } from '@lib/api';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ApiResponse, FactorNode, QuestionnaireTemplateDetail } from '../../types/index.js';

function FactorBlock({ factor, depth }: { factor: FactorNode; depth: number }) {
  const hasChildren = factor.children.length > 0;
  const hasQuestions = factor.questions.length > 0;
  return (
    <details open={depth < 1} className="group">
      <summary
        className="flex cursor-pointer items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2 hover:bg-muted/60"
        style={{ marginLeft: `${depth * 16}px` }}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground transition-transform group-open:rotate-90">
            &#9654;
          </span>
          {factor.code && (
            <span className="rounded bg-[#1B3A5C]/10 px-1.5 py-0.5 text-xs font-mono text-[#1B3A5C] dark:bg-[#E8A838]/10 dark:text-[#E8A838]">
              {factor.code}
            </span>
          )}
          <span className="text-sm font-medium">{factor.name}</span>
        </div>
        <span className="text-xs text-muted-foreground">Optimo: {factor.optimalScore}</span>
      </summary>
      <div className="mt-2 space-y-2" style={{ marginLeft: `${depth * 16 + 16}px` }}>
        {hasQuestions && (
          <ol className="space-y-3">
            {factor.questions.map((q, i) => (
              <li key={q.id} className="space-y-1.5">
                <div className="text-sm">
                  <span className="font-semibold text-[#1B3A5C] dark:text-[#E8A838]">{i + 1}.</span>{' '}
                  {q.text}
                </div>
                {q.subQuestions.length > 0 && (
                  <ul className="ml-5 space-y-1">
                    {q.subQuestions.map((sq) => (
                      <li
                        key={sq.id}
                        className="flex items-start gap-2 text-sm text-muted-foreground"
                      >
                        <input
                          type="checkbox"
                          disabled
                          className="mt-0.5 size-4 rounded border-muted-foreground/40"
                        />
                        <span>{sq.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        )}
        {hasChildren &&
          factor.children.map((c) => <FactorBlock key={c.id} factor={c} depth={depth + 1} />)}
      </div>
    </details>
  );
}

export default function QuestionnaireDetailPage() {
  const { formCode } = useParams<{ formCode: string }>();
  const [tp, setTp] = useState<QuestionnaireTemplateDetail | null>(null);
  const [ld, setLd] = useState(true);
  const [er, setEr] = useState<string | null>(null);

  useEffect(() => {
    if (!formCode) return;
    (async () => {
      setLd(true);
      setEr(null);
      try {
        const { data } = await api.get<ApiResponse<QuestionnaireTemplateDetail>>(
          `/questionnaires/templates/${formCode}`,
        );
        if (data.success && data.data) setTp(data.data);
      } catch {
        setEr('Error al cargar el cuestionario');
      } finally {
        setLd(false);
      }
    })();
  }, [formCode]);

  if (ld)
    return (
      <div className="flex items-center justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  if (er) return <ErrorMessage message={er} />;
  if (!tp) return <ErrorMessage message="Cuestionario no encontrado" />;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/questionnaires">
          <Button variant="ghost" size="sm" className="mb-2">
            <ArrowLeft className="size-4" />
            Volver
          </Button>
        </Link>
        <h1 className="text-2xl font-bold text-foreground">
          <span className="text-[#1B3A5C] dark:text-[#E8A838]">{tp.formCode}</span> &mdash;{' '}
          {tp.name}
        </h1>
        {tp.description && <p className="mt-1 text-sm text-muted-foreground">{tp.description}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { l: 'Componentes', v: tp.stats.components },
          { l: 'Factores', v: tp.stats.factors },
          { l: 'Preguntas', v: tp.stats.questions },
          { l: 'Sub-items', v: tp.stats.subQuestions },
        ].map((s) => (
          <Card key={s.l}>
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{s.l}</div>
              <div className="mt-1 text-2xl font-bold text-[#1B3A5C] dark:text-[#E8A838]">
                {s.v}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="space-y-4">
        {tp.components.map((c) => (
          <Card key={c.id}>
            <CardContent className="p-5">
              <h2 className="mb-4 text-lg font-semibold text-[#1B3A5C] dark:text-[#E8A838]">
                {c.name}
              </h2>
              <div className="space-y-2">
                {c.factors.map((f) => (
                  <FactorBlock key={f.id} factor={f} depth={0} />
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
