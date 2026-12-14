import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { api } from '@lib/api';
import { downloadFile } from '@lib/download';
import { useAuthStore } from '@stores/authStore';
import { FileText, Image, Loader2, Paperclip, Trash2, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiResponse, FileRecord } from '../../types/index.js';

const MAX_MB = 10;

function fileIcon(mimeType: string) {
  if (mimeType.startsWith('image/')) return <Image className="size-4 shrink-0 text-blue-500" />;
  return <FileText className="size-4 shrink-0 text-[#1B3A5C]" />;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface Props {
  entityType: string;
  entityId: string;
  readOnly?: boolean;
  compact?: boolean;
}

export function FileAttachments({
  entityType,
  entityId,
  readOnly = false,
  compact = false,
}: Props) {
  const { user } = useAuthStore();
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchFiles = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ entityType, entityId });
      const { data } = await api.get<ApiResponse<FileRecord[]>>(`/files?${params}`);
      if (data.success && data.data) setFiles(data.data);
    } catch {
      setError('Error al cargar archivos');
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  const uploadFile = async (file: File) => {
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`El archivo supera el límite de ${MAX_MB} MB`);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('entityType', entityType);
      form.append('entityId', entityId);
      const { data } = await api.post<ApiResponse<FileRecord>>('/files/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (data.success && data.data) setFiles((prev) => [data.data!, ...prev]);
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al subir archivo');
    } finally {
      setUploading(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void uploadFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      void uploadFile(file);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('¿Eliminar este archivo? Esta acción no se puede deshacer.')) return;
    setDeletingId(id);
    try {
      await api.delete(`/files/${id}`);
      setFiles((prev) => prev.filter((f) => f.id !== id));
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al eliminar archivo');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownload = async (file: FileRecord) => {
    setError(null);
    const isViewable = file.mimeType.startsWith('image/') || file.mimeType === 'application/pdf';
    try {
      if (isViewable) {
        const response = await api.get(`/files/${file.id}/download`, { responseType: 'blob' });
        const url = URL.createObjectURL(response.data as Blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else {
        await downloadFile(`/files/${file.id}/download`, file.originalName);
      }
    } catch {
      setError('Error al abrir el archivo');
    }
  };

  const canDelete = (file: FileRecord) => {
    if (!user) return false;
    return file.uploadedBy.id === user.id || user.role === 'ADMIN' || user.role === 'GERENTE';
  };

  if (compact && files.length === 0 && readOnly) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
          <Paperclip className="size-3.5" />
          Evidencias {files.length > 0 && `(${files.length})`}
        </h3>
        {!readOnly && (
          <Button
            size="sm"
            variant="outline"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="h-7 px-2 text-xs"
          >
            {uploading ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Upload className="size-3" />
            )}
            Subir
          </Button>
        )}
      </div>

      {!readOnly && (
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.xlsx,.xls,.docx,.doc,.txt,.csv"
          onChange={handleInputChange}
          className="hidden"
        />
      )}

      {error && (
        <div className="flex items-center justify-between rounded-md bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X className="size-3" />
          </button>
        </div>
      )}

      {!readOnly && (
        // biome-ignore lint/a11y/noStaticElementInteractions: Zona de arrastre (mouse); por teclado se adjunta con el botón del encabezado que abre el mismo selector
        // biome-ignore lint/a11y/useKeyWithClickEvents: Zona de arrastre (mouse); por teclado se adjunta con el botón del encabezado que abre el mismo selector
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-md border-2 border-dashed px-4 py-3 text-center text-xs text-muted-foreground transition-colors ${dragOver ? 'border-[#1B3A5C] bg-[#1B3A5C]/5' : 'border-muted hover:border-muted-foreground/40'}`}
        >
          {uploading
            ? 'Subiendo...'
            : 'Arrastra un archivo aquí o haz clic para seleccionar (máx. 10 MB)'}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-2">
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        </div>
      ) : files.length === 0 ? (
        !readOnly && (
          <p className="text-center text-xs text-muted-foreground py-1">Sin archivos adjuntos</p>
        )
      ) : (
        <ul className="space-y-1">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-xs"
            >
              {fileIcon(f.mimeType)}
              <button
                type="button"
                onClick={() => handleDownload(f)}
                className="flex-1 truncate text-left text-foreground hover:text-[#1B3A5C] hover:underline dark:hover:text-[#E8A838]"
                title={f.originalName}
              >
                {f.originalName}
              </button>
              <span className="shrink-0 text-muted-foreground">{formatBytes(f.sizeBytes)}</span>
              <span className="shrink-0 text-muted-foreground hidden sm:inline">
                {f.uploadedBy.fullName}
              </span>
              {canDelete(f) && (
                <button
                  type="button"
                  onClick={() => handleDelete(f.id)}
                  disabled={deletingId === f.id}
                  className="shrink-0 text-muted-foreground hover:text-red-600 disabled:opacity-50"
                  title="Eliminar"
                >
                  {deletingId === f.id ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Standalone card wrapper for use in full pages
export function FileAttachmentsCard({
  entityType,
  entityId,
  readOnly,
  title,
}: {
  entityType: string;
  entityId: string;
  readOnly?: boolean;
  title?: string;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        {title && <h2 className="mb-3 text-base font-semibold text-foreground">{title}</h2>}
        <FileAttachments entityType={entityType} entityId={entityId} readOnly={readOnly} />
      </CardContent>
    </Card>
  );
}
