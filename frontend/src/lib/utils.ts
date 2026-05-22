import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const BACKEND_ORIGIN = (import.meta.env.VITE_API_URL as string | undefined ?? 'http://localhost:3000/api/v1').replace(/\/api\/v1$/, '');

export function resolveAvatarUrl(avatarUrl: string): string {
  if (avatarUrl.startsWith('http')) return avatarUrl;
  return `${BACKEND_ORIGIN}${avatarUrl}`;
}
