import { api } from './api';

function triggerDownload(blob: Blob, filename: string): void {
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

export async function downloadFilePost(url: string, body: unknown, filename: string): Promise<void> {
  const response = await api.post(url, body, { responseType: 'blob' });
  triggerDownload(response.data as Blob, filename);
}
