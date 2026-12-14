#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// backup-decrypt.mjs — Descifra un backup `.sql.gz.enc` producido por el servidor.
//
// Formato:  magic("DCBK1",5) | salt(16) | ephPubRaw(32) | iv(12) | ciphertext | tag(16)
// Cripto:   X25519 (efímero × privada) → HKDF-SHA256 → AES-256-GCM.
//
// Uso:
//   node scripts/backup-decrypt.mjs <archivo.sql.gz.enc> [clavePrivadaBase64] [salida.sql.gz]
//   (la clave también puede venir de la env BACKUP_PRIVATE_KEY)
//
// Inverso de backend/src/shared/utils/backup-crypto.ts (mismas constantes).
// ─────────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from 'node:fs';
import {
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  hkdfSync,
} from 'node:crypto';

const MAGIC = Buffer.from('DCBK1', 'ascii');
const HKDF_INFO = Buffer.from('DCBK1-v1', 'ascii');
const X25519_SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');
const SALT_LEN = 16;
const IV_LEN = 12;
const KEY_LEN = 32;
const RAW_PUB_LEN = 32;
const TAG_LEN = 16;

const [, , inFile, privArg, outArg] = process.argv;
const privB64 = privArg || process.env.BACKUP_PRIVATE_KEY;

if (!inFile || !privB64) {
  console.error('Uso: node scripts/backup-decrypt.mjs <archivo.sql.gz.enc> [clavePrivadaBase64] [salida]');
  console.error('  (o exporta BACKUP_PRIVATE_KEY en el entorno)');
  process.exit(1);
}

const outFile = outArg || inFile.replace(/\.enc$/, '');
if (outFile === inFile) {
  console.error('❌ El archivo de entrada no termina en .enc; especifica la salida explícitamente.');
  process.exit(1);
}

const input = readFileSync(inFile);

let off = 0;
const magic = input.subarray(off, (off += MAGIC.length));
if (!magic.equals(MAGIC)) {
  console.error('❌ Formato inválido (magic mismatch). ¿Es un backup cifrado DCBK1?');
  process.exit(1);
}
const salt = input.subarray(off, (off += SALT_LEN));
const ephRaw = input.subarray(off, (off += RAW_PUB_LEN));
const iv = input.subarray(off, (off += IV_LEN));
const tag = input.subarray(input.length - TAG_LEN);
const ciphertext = input.subarray(off, input.length - TAG_LEN);

const privateKey = createPrivateKey({
  key: Buffer.from(privB64, 'base64'),
  format: 'der',
  type: 'pkcs8',
});
const ephPub = createPublicKey({
  key: Buffer.concat([X25519_SPKI_PREFIX, ephRaw]),
  format: 'der',
  type: 'spki',
});

const shared = diffieHellman({ privateKey, publicKey: ephPub });
const key = Buffer.from(hkdfSync('sha256', shared, salt, HKDF_INFO, KEY_LEN));

const decipher = createDecipheriv('aes-256-gcm', key, iv);
decipher.setAuthTag(tag);

let plain;
try {
  plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
} catch {
  console.error('❌ Descifrado falló (authTag inválido). Clave incorrecta o archivo corrupto.');
  process.exit(1);
}

writeFileSync(outFile, plain);
console.log(`✓ Descifrado: ${outFile} (${(plain.length / 1024 / 1024).toFixed(2)} MB)`);
