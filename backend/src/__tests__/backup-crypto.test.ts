import { describe, it, expect } from 'vitest';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  X25519GcmEncrypt,
  decryptBuffer,
  generateBackupKeyPair,
  MAGIC,
  ALGORITHM,
} from '../shared/utils/backup-crypto.js';

/** Cifra un buffer pasándolo por el Transform y devuelve el resultado completo. */
async function encrypt(plain: Buffer, publicKey: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const sink = new (await import('node:stream')).Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await pipeline(Readable.from(plain), new X25519GcmEncrypt(publicKey), sink);
  return Buffer.concat(chunks);
}

describe('backup-crypto (x25519-aes256gcm)', () => {
  it('round-trip: cifrar → descifrar devuelve el original', async () => {
    const { publicKey, privateKey } = generateBackupKeyPair();
    const plain = Buffer.from('CREATE TABLE x (id int);\n'.repeat(5000), 'utf8');

    const enc = await encrypt(plain, publicKey);
    expect(enc.subarray(0, MAGIC.length).equals(MAGIC)).toBe(true);
    expect(enc.length).toBeGreaterThan(plain.length); // header + tag

    const dec = decryptBuffer(enc, privateKey);
    expect(dec.equals(plain)).toBe(true);
  });

  it('descifra con la clave equivocada → falla (authTag)', async () => {
    const recipient = generateBackupKeyPair();
    const other = generateBackupKeyPair();
    const enc = await encrypt(Buffer.from('secreto'), recipient.publicKey);

    expect(() => decryptBuffer(enc, other.privateKey)).toThrow();
  });

  it('detecta manipulación del ciphertext', async () => {
    const { publicKey, privateKey } = generateBackupKeyPair();
    const enc = await encrypt(Buffer.from('datos importantes'), publicKey);
    enc[enc.length - 20] ^= 0xff; // voltea un byte del ciphertext

    expect(() => decryptBuffer(enc, privateKey)).toThrow();
  });

  it('ALGORITHM y MAGIC son estables', () => {
    expect(ALGORITHM).toBe('x25519-aes256gcm');
    expect(MAGIC.toString('ascii')).toBe('DCBK1');
  });

  it('interop: el script backup-decrypt.mjs descifra la salida del Transform', async () => {
    const { publicKey, privateKey } = generateBackupKeyPair();
    const plain = Buffer.from('contenido de prueba para el script\n'.repeat(2000), 'utf8');
    const enc = await encrypt(plain, publicKey);

    const dir = mkdtempSync(path.join(tmpdir(), 'coso2-decrypt-'));
    const encPath = path.join(dir, 'backup.sql.gz.enc');
    const outPath = path.join(dir, 'backup.sql.gz');
    writeFileSync(encPath, enc);

    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const script = path.resolve(__dirname, '../../../scripts/backup-decrypt.mjs');

    try {
      execFileSync(process.execPath, [script, encPath, privateKey, outPath], { stdio: 'pipe' });
      expect(readFileSync(outPath).equals(plain)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
