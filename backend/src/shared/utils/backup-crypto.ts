import {
  Transform,
  type TransformCallback,
} from 'node:stream';
import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  type KeyObject,
} from 'node:crypto';

/**
 * Cifrado de backups estilo `age` — X25519 (clave pública del destinatario) + AES-256-GCM,
 * 100% Node (`node:crypto`), sin binario externo ni dependencias npm.
 *
 * El servidor solo conoce la clave PÚBLICA (`BACKUP_PUBLIC_KEY`). La privada vive offline,
 * así un backup robado no es descifrable sin ella.
 *
 * Formato de archivo (`.sql.gz.enc`):
 *   magic("DCBK1", 5) | salt(16) | ephPubRaw(32) | iv(12) | ciphertext | authTag(16)
 *
 * Por cada backup se genera un par efímero X25519; el secreto compartido
 * (efímero.priv × destinatario.pub) se deriva con HKDF-SHA256 a una clave AES de 32 bytes.
 */

export const ALGORITHM = 'x25519-aes256gcm';
export const MAGIC = Buffer.from('DCBK1', 'ascii'); // 5 bytes
const HKDF_INFO = Buffer.from('DCBK1-v1', 'ascii');
const SALT_LEN = 16;
const IV_LEN = 12;
const KEY_LEN = 32;
const RAW_PUB_LEN = 32;

/** Prefijo DER SPKI de una clave pública X25519 (12 bytes), seguido de los 32 bytes crudos. */
export const X25519_SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');

/** Extrae los 32 bytes crudos de la clave pública desde su SPKI DER. */
function rawPubFromKeyObject(key: KeyObject): Buffer {
  const der = key.export({ type: 'spki', format: 'der' });
  return Buffer.from(der.subarray(der.length - RAW_PUB_LEN));
}

/** Reconstruye un KeyObject público X25519 a partir de los 32 bytes crudos. */
export function publicKeyFromRaw(raw: Buffer): KeyObject {
  const spki = Buffer.concat([X25519_SPKI_PREFIX, raw]);
  return createPublicKey({ key: spki, format: 'der', type: 'spki' });
}

/** Carga la clave pública del destinatario desde base64 SPKI (valor de `BACKUP_PUBLIC_KEY`). */
export function publicKeyFromSpkiBase64(b64: string): KeyObject {
  return createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' });
}

/** Genera un par X25519 nuevo. Devuelve base64 SPKI (pública) y base64 PKCS8 (privada). */
export function generateBackupKeyPair(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = generateKeyPairSync('x25519');
  return {
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
}

/**
 * Transform que cifra su entrada con la clave pública del destinatario.
 * Antepone la cabecera (magic|salt|ephPub|iv) y agrega el authTag al final.
 * Pensado para `pipeline(pg_dump|gzip → X25519GcmEncrypt → fileStream)`.
 */
export class X25519GcmEncrypt extends Transform {
  private readonly cipher;
  private readonly header: Buffer;
  private headerWritten = false;

  constructor(recipientPubBase64: string) {
    super();
    const recipient = publicKeyFromSpkiBase64(recipientPubBase64);
    const eph = generateKeyPairSync('x25519');
    const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: recipient });
    const salt = randomBytes(SALT_LEN);
    const key = Buffer.from(hkdfSync('sha256', shared, salt, HKDF_INFO, KEY_LEN));
    const iv = randomBytes(IV_LEN);
    this.cipher = createCipheriv('aes-256-gcm', key, iv);
    this.header = Buffer.concat([MAGIC, salt, rawPubFromKeyObject(eph.publicKey), iv]);
  }

  private ensureHeader(): void {
    if (!this.headerWritten) {
      this.push(this.header);
      this.headerWritten = true;
    }
  }

  override _transform(chunk: Buffer, _enc: BufferEncoding, cb: TransformCallback): void {
    try {
      this.ensureHeader();
      this.push(this.cipher.update(chunk));
      cb();
    } catch (err) {
      cb(err as Error);
    }
  }

  override _flush(cb: TransformCallback): void {
    try {
      this.ensureHeader();
      this.push(this.cipher.final());
      this.push(this.cipher.getAuthTag());
      cb();
    } catch (err) {
      cb(err as Error);
    }
  }
}

/**
 * Descifra un buffer producido por {@link X25519GcmEncrypt} usando la clave privada (base64 PKCS8).
 * Para todo el archivo en memoria — apto para tests y CLI; el restore en producción usa el script.
 */
export function decryptBuffer(input: Buffer, privateKeyPkcs8Base64: string): Buffer {
  let off = 0;
  const magic = input.subarray(off, (off += MAGIC.length));
  if (!magic.equals(MAGIC)) throw new Error('Formato de backup inválido (magic mismatch)');
  const salt = input.subarray(off, (off += SALT_LEN));
  const ephRaw = input.subarray(off, (off += RAW_PUB_LEN));
  const iv = input.subarray(off, (off += IV_LEN));
  const tag = input.subarray(input.length - 16);
  const ciphertext = input.subarray(off, input.length - 16);

  const privateKey = createPrivateKey({
    key: Buffer.from(privateKeyPkcs8Base64, 'base64'),
    format: 'der',
    type: 'pkcs8',
  });
  const shared = diffieHellman({ privateKey, publicKey: publicKeyFromRaw(Buffer.from(ephRaw)) });
  const key = Buffer.from(hkdfSync('sha256', shared, salt, HKDF_INFO, KEY_LEN));
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
