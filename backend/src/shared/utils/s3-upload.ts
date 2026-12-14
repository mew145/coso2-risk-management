import { readFileSync } from 'node:fs';
import { createHash, createHmac } from 'node:crypto';
import { request } from 'node:https';
import { env } from '../../config/env.js';
import { logger } from './logger.js';

/**
 * Upload offsite de backups a almacenamiento S3-compatible (AWS S3 / Backblaze B2 /
 * Cloudflare R2 / MinIO) con AWS Signature V4, 100% Node — sin SDK ni dependencias.
 *
 * Path-style: https://{endpoint}/{bucket}/{key}. El archivo ya va cifrado en disco,
 * así que subirlo es seguro aunque el bucket no sea privado (defensa en profundidad: hazlo privado igual).
 *
 * Se activa solo si están definidas las env BACKUP_S3_{ENDPOINT,BUCKET,ACCESS_KEY,SECRET_KEY}.
 */

const SERVICE = 's3';

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function signingKey(secret: string, date: string, region: string): Buffer {
  const kDate = hmac(`AWS4${secret}`, date);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, SERVICE);
  return hmac(kService, 'aws4_request');
}

/** ¿Está configurado el destino offsite? */
export function offsiteConfigured(): boolean {
  return !!(
    env.BACKUP_S3_ENDPOINT &&
    env.BACKUP_S3_BUCKET &&
    env.BACKUP_S3_ACCESS_KEY &&
    env.BACKUP_S3_SECRET_KEY
  );
}

/**
 * Sube un archivo local a S3 con `PUT object`. El cuerpo se firma (payload hash real).
 * Lee el archivo completo en memoria — apto para dumps de tamaño moderado.
 * Devuelve la key remota si tuvo éxito.
 */
export async function uploadFileToS3(localPath: string, filename: string): Promise<string> {
  if (!offsiteConfigured()) {
    throw new Error('Offsite S3 no está configurado (faltan env BACKUP_S3_*)');
  }
  const endpoint = env.BACKUP_S3_ENDPOINT!;
  const bucket = env.BACKUP_S3_BUCKET!;
  const accessKey = env.BACKUP_S3_ACCESS_KEY!;
  const secretKey = env.BACKUP_S3_SECRET_KEY!;
  const region = env.BACKUP_S3_REGION;
  const prefix = env.BACKUP_S3_PREFIX.replace(/^\/+|\/+$/g, '');

  const body = readFileSync(localPath);
  const payloadHash = sha256Hex(body);

  const key = prefix ? `${prefix}/${filename}` : filename;
  // Encode cada segmento del path preservando las barras.
  const canonicalUri = `/${bucket}/${key}`
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8);

  const canonicalHeaders =
    `host:${endpoint}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '', // query string vacío
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${SERVICE}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signature = createHmac('sha256', signingKey(secretKey, dateStamp, region))
    .update(stringToSign, 'utf8')
    .digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return new Promise<string>((resolve, reject) => {
    const req = request(
      {
        method: 'PUT',
        host: endpoint,
        path: canonicalUri,
        headers: {
          Host: endpoint,
          'x-amz-content-sha256': payloadHash,
          'x-amz-date': amzDate,
          Authorization: authorization,
          'Content-Length': body.length,
          'Content-Type': 'application/octet-stream',
        },
      },
      (res) => {
        let resBody = '';
        res.on('data', (c) => (resBody += c.toString()));
        res.on('end', () => {
          const status = res.statusCode ?? 0;
          if (status >= 200 && status < 300) {
            resolve(key);
          } else {
            reject(new Error(`S3 PUT ${status}: ${resBody.slice(0, 300)}`));
          }
        });
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}

/** Sube best-effort: loguea y NO lanza (el backup local ya está; offsite es defensa extra). */
export async function uploadFileToS3Safe(localPath: string, filename: string): Promise<boolean> {
  if (!offsiteConfigured()) return false;
  try {
    const key = await uploadFileToS3(localPath, filename);
    logger.info('backup: offsite upload ok', { key });
    return true;
  } catch (err) {
    logger.error('backup: offsite upload failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}
