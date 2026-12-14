import { api } from '@lib/api';
import { Loader2, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ApiResponse, AuditVerifyResult } from '../../types/index.js';

/** Verifica la integridad de la cadena de hashes y muestra el resultado. */
export function IntegrityBadge({ compact }: { compact?: boolean }) {
  const [result, setResult] = useState<AuditVerifyResult | null>(null);
  const [loading, setLoading] = useState(true);

  const verify = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<ApiResponse<AuditVerifyResult>>('/audit/verify');
      if (data.data) setResult(data.data);
    } catch {
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    verify();
  }, [verify]);

  const intact = result?.status === 'INTACT' || result?.status === 'EMPTY';
  const Icon = loading ? Loader2 : intact ? ShieldCheck : ShieldAlert;
  const color = intact ? 'var(--color-status-green)' : 'var(--color-status-red)';
  const bg = intact ? 'rgb(16 185 129 / 0.10)' : 'rgb(239 68 68 / 0.12)';

  const text = loading
    ? 'Verificando…'
    : !result
      ? 'Integridad no disponible'
      : result.status === 'EMPTY'
        ? 'Sin eslabones'
        : result.status === 'INTACT'
          ? `Cadena íntegra (${result.totalChained})`
          : `Integridad comprometida en #${result.firstBrokenSeq}`;

  return (
    <div
      className="inline-flex items-center gap-2 rounded-full px-3 py-1.5"
      style={{ background: bg }}
    >
      <Icon className={`size-4 ${loading ? 'animate-spin' : ''}`} style={{ color }} />
      <span className="text-[12px] font-semibold" style={{ color }}>
        {text}
      </span>
      {!compact && !loading && (
        <button
          type="button"
          onClick={verify}
          className="text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]"
          title="Re-verificar"
        >
          <RefreshCw className="size-3.5" />
        </button>
      )}
    </div>
  );
}
