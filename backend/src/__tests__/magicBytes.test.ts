import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { writeFileSync, unlinkSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { validateMagicBytes } from '../shared/utils/magicBytes.js';

const TMP = path.join(tmpdir(), 'coso2-magic-test');

const SIGS = {
  pdf:  Buffer.from('25504446312E342E', 'hex'),                                   // %PDF1.4.
  png:  Buffer.from('89504E470D0A1A0A0000000D49484452', 'hex'),                   // PNG full header
  jpg:  Buffer.from('FFD8FFE000104A464946', 'hex'),                               // JPEG/JFIF
  gif:  Buffer.from('474946383961010001000000', 'hex'),                           // GIF89a
  webp: Buffer.from('524946461A000000574542505650', 'hex'),                       // RIFF...WEBP
  zip:  Buffer.from('504B0304140000000800', 'hex'),                               // ZIP/Office
  txt:  Buffer.from('Hello world\n', 'utf8'),
  fake: Buffer.from('FAKEDATA00000000', 'hex'),                                   // No signature
};

function writeTmp(name: string, buf: Buffer): string {
  const p = path.join(TMP, name);
  writeFileSync(p, buf);
  return p;
}

describe('validateMagicBytes', () => {
  beforeAll(() => {
    if (!existsSync(TMP)) mkdirSync(TMP, { recursive: true });
  });

  afterAll(() => {
    rmSync(TMP, { recursive: true, force: true });
  });

  it('acepta PDF con firma %PDF correcta', async () => {
    const p = writeTmp('valid.pdf', SIGS.pdf);
    expect(await validateMagicBytes(p, 'application/pdf')).toBe(true);
    unlinkSync(p);
  });

  it('acepta PNG con magic bytes correctos', async () => {
    const p = writeTmp('valid.png', SIGS.png);
    expect(await validateMagicBytes(p, 'image/png')).toBe(true);
    unlinkSync(p);
  });

  it('acepta JPEG con FFD8FF', async () => {
    const p = writeTmp('valid.jpg', SIGS.jpg);
    expect(await validateMagicBytes(p, 'image/jpeg')).toBe(true);
    unlinkSync(p);
  });

  it('acepta GIF89a', async () => {
    const p = writeTmp('valid.gif', SIGS.gif);
    expect(await validateMagicBytes(p, 'image/gif')).toBe(true);
    unlinkSync(p);
  });

  it('acepta WEBP (RIFF + WEBP en offset 8)', async () => {
    const p = writeTmp('valid.webp', SIGS.webp);
    expect(await validateMagicBytes(p, 'image/webp')).toBe(true);
    unlinkSync(p);
  });

  it('acepta XLSX (ZIP signature)', async () => {
    const p = writeTmp('valid.xlsx', SIGS.zip);
    expect(await validateMagicBytes(p, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe(true);
    unlinkSync(p);
  });

  it('rechaza archivo con firma incorrecta declarado como PDF', async () => {
    const p = writeTmp('fake.pdf', SIGS.fake);
    expect(await validateMagicBytes(p, 'application/pdf')).toBe(false);
    unlinkSync(p);
  });

  it('rechaza .exe renombrado a .png (sin magic bytes PNG)', async () => {
    const fakeExe = Buffer.from('4D5A90000300000004000000', 'hex'); // MZ header (PE/EXE)
    const p = writeTmp('virus.png', fakeExe);
    expect(await validateMagicBytes(p, 'image/png')).toBe(false);
    unlinkSync(p);
  });

  it('confía en text/* sin validación binaria', async () => {
    const p = writeTmp('valid.csv', SIGS.txt);
    expect(await validateMagicBytes(p, 'text/csv')).toBe(true);
    unlinkSync(p);
  });

  it('confía en MIME desconocido sin validación', async () => {
    const p = writeTmp('weird.bin', SIGS.fake);
    expect(await validateMagicBytes(p, 'application/x-unknown')).toBe(true);
    unlinkSync(p);
  });

  it('rechaza WEBP con RIFF pero sin marcador WEBP en offset 8', async () => {
    const rifNotWebp = Buffer.from('524946461A000000534F554E444154', 'hex'); // RIFF...SOUND
    const p = writeTmp('notwebp.webp', rifNotWebp);
    expect(await validateMagicBytes(p, 'image/webp')).toBe(false);
    unlinkSync(p);
  });
});
