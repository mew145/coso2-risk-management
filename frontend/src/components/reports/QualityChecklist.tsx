import { CheckCircle2, Circle } from 'lucide-react';
import { useEffect, useState } from 'react';

// CGR G/CE-018 v2 § 7.1 — 10 cualidades de un informe de auditoría
const CUALIDADES = [
  { id: 'q1', label: 'Importancia del contenido', hint: 'Asuntos materiales únicamente.' },
  { id: 'q2', label: 'Utilidad', hint: 'Genera acción constructiva.' },
  { id: 'q3', label: 'Completo y suficiente', hint: 'Todos los aspectos relevantes.' },
  { id: 'q4', label: 'Oportunidad', hint: 'Emitido sin retraso indebido.' },
  { id: 'q5', label: 'Objetividad', hint: 'Libre de distorsión.' },
  { id: 'q6', label: 'Equidad', hint: 'Justo e imparcial.' },
  { id: 'q7', label: 'Argumentos convincentes', hint: 'Deficiencias bien sustentadas.' },
  { id: 'q8', label: 'Claridad y simplicidad', hint: 'Ordenamiento lógico.' },
  { id: 'q9', label: 'Concisión', hint: 'Sin detalles innecesarios.' },
  { id: 'q10', label: 'Tono constructivo', hint: 'Lenguaje no defensivo.' },
] as const;

interface QualityChecklistProps {
  storageKey: string;
}

/**
 * Checklist de las 10 cualidades de informes (CGR § 7.1).
 * Persiste en localStorage por `storageKey` (e.g. projectId).
 * Antes de marcar el informe como "Final", el auditor debe completar este checklist.
 */
export function QualityChecklist({ storageKey }: QualityChecklistProps) {
  const k = `dc.cgr.qualityChecklist.${storageKey}`;
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(k);
      if (raw) setChecked(JSON.parse(raw) as Record<string, boolean>);
    } catch {
      /* ignore */
    }
  }, [k]);

  useEffect(() => {
    try {
      localStorage.setItem(k, JSON.stringify(checked));
    } catch {
      /* ignore */
    }
  }, [k, checked]);

  const toggle = (id: string) => setChecked((p) => ({ ...p, [id]: !p[id] }));
  const completed = CUALIDADES.filter((c) => checked[c.id]).length;
  const pct = Math.round((completed / CUALIDADES.length) * 100);

  return (
    <div
      className="rounded-[var(--ds-radius-card,14px)] border bg-card overflow-hidden"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <header
        className="flex items-center justify-between gap-3 px-5 py-3.5"
        style={{ background: 'var(--ds-primary)', color: 'white' }}
      >
        <div>
          <div className="text-[13px] font-semibold">
            Checklist de calidad del informe (CGR § 7.1)
          </div>
          <div className="text-[11.5px] opacity-85">
            Las 10 cualidades obligatorias antes de marcar el informe como Final
          </div>
        </div>
        <div className="rounded-full bg-white/15 px-3 py-1 text-[12px] font-semibold">
          {completed}/{CUALIDADES.length} · {pct}%
        </div>
      </header>
      <ul className="divide-y" style={{ borderColor: 'var(--ds-border)' }}>
        {CUALIDADES.map((c, i) => (
          <li key={c.id}>
            <button
              type="button"
              aria-pressed={!!checked[c.id]}
              onClick={() => toggle(c.id)}
              className="flex w-full cursor-pointer items-start gap-3 px-5 py-3 text-left hover:bg-[var(--ds-hover)]"
            >
              {checked[c.id] ? (
                <CheckCircle2
                  className="mt-0.5 size-5 shrink-0"
                  style={{ color: 'var(--color-status-green)' }}
                />
              ) : (
                <Circle className="mt-0.5 size-5 shrink-0 text-[var(--ds-fg-subtle)]" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-[var(--ds-fg-subtle)]">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span
                    className={`text-[13px] font-medium ${checked[c.id] ? 'text-[var(--ds-fg-muted)] line-through' : 'text-[var(--ds-fg)]'}`}
                  >
                    {c.label}
                  </span>
                </div>
                <div className="text-[11.5px] text-[var(--ds-fg-muted)]">{c.hint}</div>
              </div>
            </button>
          </li>
        ))}
      </ul>
      {pct < 100 && (
        <div
          className="border-t px-5 py-3 text-[12px]"
          style={{
            borderColor: 'var(--ds-border)',
            background: 'rgb(245 158 11 / 0.08)',
            color: 'var(--color-status-yellow)',
          }}
        >
          Faltan {CUALIDADES.length - completed} cualidad(es) por confirmar antes de marcar el
          informe como Final.
        </div>
      )}
    </div>
  );
}
