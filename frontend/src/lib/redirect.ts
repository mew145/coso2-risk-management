/**
 * Deep-link post-login: guarda la ruta que el usuario intentó abrir sin sesión y
 * la recupera tras login local u OAuth (el round-trip OAuth pierde el state del router,
 * por eso también se persiste en sessionStorage).
 */
const KEY = 'postLoginRedirect';

/** Rutas a las que nunca se redirige tras login (evita loops). */
function isSafe(path: string | null | undefined): path is string {
  return (
    !!path &&
    path.startsWith('/') &&
    !path.startsWith('//') &&
    !path.startsWith('/login') &&
    !path.startsWith('/auth/')
  );
}

export function savePostLoginRedirect(path: string): void {
  if (!isSafe(path)) return;
  try {
    sessionStorage.setItem(KEY, path);
  } catch {
    /* storage bloqueado */
  }
}

/** Lee (y opcionalmente consume) la ruta guardada. `fallback` si no hay ninguna válida. */
export function getPostLoginRedirect(
  stateFrom?: string | null,
  consume = false,
  fallback = '/dashboard',
): string {
  let stored: string | null = null;
  try {
    stored = sessionStorage.getItem(KEY);
    if (consume) sessionStorage.removeItem(KEY);
  } catch {
    /* storage bloqueado */
  }
  if (isSafe(stateFrom)) return stateFrom;
  if (isSafe(stored)) return stored;
  return fallback;
}

/** Extrae `from` (pathname+search+hash) del `location.state` puesto por ProtectedRoute. */
export function fromLocationState(state: unknown): string | null {
  const from = (state as { from?: { pathname?: string; search?: string; hash?: string } } | null)
    ?.from;
  if (!from?.pathname) return null;
  return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`;
}
