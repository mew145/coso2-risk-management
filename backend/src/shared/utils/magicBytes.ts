import fs from 'fs';

// Firma binaria por MIME declarado. Defensa contra usuarios que renombran un
// .exe a .pdf para saltar el fileFilter (que solo mira el Content-Type cliente).
const MAGIC: Record<string, Buffer[]> = {
  'application/pdf': [Buffer.from('25504446', 'hex')], // %PDF
  'image/png': [Buffer.from('89504E470D0A1A0A', 'hex')],
  'image/jpeg': [Buffer.from('FFD8FF', 'hex')],
  'image/gif': [
    Buffer.from('474946383761', 'hex'), // GIF87a
    Buffer.from('474946383961', 'hex'), // GIF89a
  ],
  'image/webp': [Buffer.from('52494646', 'hex')], // RIFF (+ check WEBP en offset 8)
  'application/zip': [Buffer.from('504B0304', 'hex')],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [Buffer.from('504B0304', 'hex')],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [Buffer.from('504B0304', 'hex')],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': [Buffer.from('504B0304', 'hex')],
  'application/vnd.ms-excel': [
    Buffer.from('504B0304', 'hex'),
    Buffer.from('D0CF11E0A1B11AE1', 'hex'), // OLE2 legacy
  ],
  'application/msword': [Buffer.from('D0CF11E0A1B11AE1', 'hex')],
};

export async function validateMagicBytes(filePath: string, declaredMime: string): Promise<boolean> {
  // Text: no firma binaria fiable. Confiar en filtro previo.
  if (declaredMime.startsWith('text/')) return true;

  const signatures = MAGIC[declaredMime];
  if (!signatures) return true; // MIME sin firma registrada: confiar en filtro previo

  const fd = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(16);
    await fd.read(buf, 0, 16, 0);

    for (const sig of signatures) {
      if (buf.subarray(0, sig.length).equals(sig)) {
        // WEBP exige check adicional de marcador en offset 8
        if (declaredMime === 'image/webp') {
          if (buf.subarray(8, 12).toString('ascii') === 'WEBP') return true;
          continue;
        }
        return true;
      }
    }
    return false;
  } finally {
    await fd.close();
  }
}

export async function assertMagicBytesOrUnlink(filePath: string, declaredMime: string): Promise<void> {
  const ok = await validateMagicBytes(filePath, declaredMime);
  if (!ok) {
    try { fs.unlinkSync(filePath); } catch { /* ignore */ }
    throw new Error('El contenido del archivo no coincide con el tipo declarado');
  }
}
