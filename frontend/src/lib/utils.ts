import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// '' = mismo origen (proxy de Vite en dev / nginx en prod).
const BACKEND_ORIGIN = ((import.meta.env.VITE_API_URL as string | undefined) || '/api/v1').replace(
  /\/api\/v1$/,
  '',
);

export function resolveAvatarUrl(avatarUrl: string): string {
  if (avatarUrl.startsWith('http')) return avatarUrl;
  return `${BACKEND_ORIGIN}${avatarUrl}`;
}
