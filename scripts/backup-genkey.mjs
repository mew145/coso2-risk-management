#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// backup-genkey.mjs — Genera un par de claves X25519 para cifrar backups.
//
// La PÚBLICA va al servidor (env BACKUP_PUBLIC_KEY). La PRIVADA se guarda OFFLINE
// (gestor de contraseñas / HSM / papel en caja fuerte). El servidor NUNCA debe
// tener la privada: así un backup robado no es descifrable.
//
// Uso:  node scripts/backup-genkey.mjs
// ─────────────────────────────────────────────────────────────────────────────
import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('x25519');
const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const priv = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');

// Modo máquina (CI/scripts): línea 1 = pública, línea 2 = privada. Sin adornos.
if (process.argv.includes('--quiet')) {
  console.log(pub);
  console.log(priv);
  process.exit(0);
}

console.log('═══════════════════════════════════════════════════════════════════');
console.log(' Par de claves X25519 para cifrado de backups (x25519-aes256gcm)');
console.log('═══════════════════════════════════════════════════════════════════');
console.log('');
console.log('# CLAVE PÚBLICA — ponla en el .env del servidor:');
console.log(`BACKUP_PUBLIC_KEY=${pub}`);
console.log('');
console.log('# CLAVE PRIVADA — GUÁRDALA OFFLINE. NO la pongas en el servidor.');
console.log('# Necesaria solo para descifrar/restaurar (scripts/backup-decrypt.mjs).');
console.log(`${priv}`);
console.log('');
console.log('⚠️  Si pierdes la clave privada, los backups cifrados serán IRRECUPERABLES.');
