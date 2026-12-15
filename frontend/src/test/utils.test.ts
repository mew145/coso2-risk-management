import { cn, resolveAvatarUrl } from '@lib/utils';
import { describe, expect, it } from 'vitest';

describe('cn (className merge)', () => {
  it('concatena strings simples', () => {
    expect(cn('foo', 'bar')).toBe('foo bar');
  });

  it('ignora falsy', () => {
    expect(cn('foo', false, null, undefined, 'bar')).toBe('foo bar');
  });

  it('clases tailwind conflictivas: gana la última (twMerge)', () => {
    expect(cn('p-4', 'p-6')).toBe('p-6');
    expect(cn('text-red-500', 'text-blue-500')).toBe('text-blue-500');
  });
});

describe('resolveAvatarUrl', () => {
  it('retorna URL absoluta intacta cuando empieza con http', () => {
    const url = 'https://lh3.googleusercontent.com/abc';
    expect(resolveAvatarUrl(url)).toBe(url);
  });

  it('path relativo: mismo origen (proxy de Vite / nginx) cuando no hay VITE_API_URL', () => {
    const result = resolveAvatarUrl('/uploads/avatars/abc.jpg');
    expect(result).toMatch(/^(https?:\/\/[^/]+)?\/uploads\/avatars\/abc\.jpg$/);
  });

  it('no incluye /api/v1 en el resultado', () => {
    const result = resolveAvatarUrl('/uploads/x.jpg');
    expect(result).not.toContain('/api/v1');
  });
});
