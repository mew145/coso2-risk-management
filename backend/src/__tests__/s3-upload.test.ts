import { describe, it, expect } from 'vitest';
import { offsiteConfigured, uploadFileToS3, uploadFileToS3Safe } from '../shared/utils/s3-upload.js';

// En el entorno de test NO se definen las env BACKUP_S3_* → offsite desactivado.
describe('s3-upload — gating por configuración', () => {
  it('offsiteConfigured() es false sin env', () => {
    expect(offsiteConfigured()).toBe(false);
  });

  it('uploadFileToS3 lanza si no está configurado', async () => {
    await expect(uploadFileToS3('/tmp/x', 'x')).rejects.toThrow(/no está configurado/i);
  });

  it('uploadFileToS3Safe devuelve false (best-effort) sin configurar — no lanza', async () => {
    await expect(uploadFileToS3Safe('/tmp/x', 'x')).resolves.toBe(false);
  });
});
