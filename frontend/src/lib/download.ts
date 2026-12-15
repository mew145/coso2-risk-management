import { api } from './api';

export function triggerDownload(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
}

export async function downloadFile(url: string, filename: string): Promise<void> {
  const response = await api.get(url, { responseType: 'blob' });
  triggerDownload(response.data as Blob, filename);
}

export async function downloadFilePost(
  url: string,
  body: unknown,
  filename: string,
): Promise<void> {
  const response = await api.post(url, body, { responseType: 'blob' });
  triggerDownload(response.data as Blob, filename);
}

/**
 * Extrae el mensaje del backend de un error de axios con `responseType: 'blob'`.
 * En esos casos el cuerpo JSON del error llega como Blob y `toastError` no lo ve.
 */
export async function blobErrorMessage(
  err: unknown,
  fallback = 'Error al generar el reporte. Intente nuevamente.',
): Promise<string> {
  const resp = (err as { response?: { data?: unknown } })?.response;
  const data = resp?.data;
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text()) as { message?: string };
      if (parsed.message) return parsed.message;
    } catch {
      /* blob no-JSON */
    }
  } else if (
    data &&
    typeof data === 'object' &&
    'message' in data &&
    typeof (data as { message: unknown }).message === 'string'
  ) {
    return (data as { message: string }).message;
  }
  return fallback;
}
