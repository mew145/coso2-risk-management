#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// backup-encrypt.mjs — Cifra un archivo con la clave pública del destinatario.
//
// Espejo de backend/src/shared/utils/backup-crypto.ts (mismo formato/constantes).
// Pensado para CI / pruebas manuales; el servidor cifra vía el Transform en streaming.
//
// Uso:
//   node scripts/backup-encrypt.mjs <entrada.sql.gz> <clavePublicaBase64> [salida.sql.gz.enc]
//
// Formato:  magic("DCBK1",5) | salt(16) | ephPubRaw(32) | iv(12) | ciphertext | tag(16)
// ─────────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from 'node:fs';
import {
  createCipheriv,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
} from 'node:crypto';

const MAGIC = Buffer.from('DCBK1', 'ascii');
const HKDF_INFO = Buffer.from('DCBK1-v1', 'ascii');
const SALT_LEN = 16;
const IV_LEN = 12;
const KEY_LEN = 32;
const RAW_PUB_LEN = 32;

const [, , inFile, pubB64, outArg] = process.argv;
if (!inFile || !pubB64) {
  console.error('Uso: node scripts/backup-encrypt.mjs <entrada> <clavePublicaBase64> [salida.enc]');
  process.exit(1);
}
const outFile = outArg || `${inFile}.enc`;

const plain = readFileSync(inFile);

const recipient = createPublicKey({ key: Buffer.from(pubB64, 'base64'), format: 'der', type: 'spki' });
const eph = generateKeyPairSync('x25519');
const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: recipient });
const salt = randomBytes(SALT_LEN);
const key = Buffer.from(hkdfSync('sha256', shared, salt, HKDF_INFO, KEY_LEN));
const iv = randomBytes(IV_LEN);

const cipher = createCipheriv('aes-256-gcm', key, iv);
const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
const tag = cipher.getAuthTag();

const ephDer = eph.publicKey.export({ type: 'spki', format: 'der' });
const ephRaw = ephDer.subarray(ephDer.length - RAW_PUB_LEN);

writeFileSync(outFile, Buffer.concat([MAGIC, salt, ephRaw, iv, ct, tag]));
console.log(`✓ Cifrado: ${outFile} (${(plain.length / 1024 / 1024).toFixed(2)} MB)`);
