const KEY = 'kodikalab.return';
/** Only private pages of the application are worth returning to; never another origin. */
const PUBLIC = /^\/($|\?|#|login|registro|recuperar-contrasena|demo\/)/;

/** Remembers, in this tab, the page that sent the visitor to sign in, and whose it was when that is known. */
export function rememberReturn(url: string, email: string | null = null): void {
  if (!url.startsWith('/') || url.startsWith('//') || PUBLIC.test(url)) return;
  try {
    globalThis.sessionStorage?.setItem(KEY, JSON.stringify({ url, email }));
  } catch { /* The user lands on the home page instead. */ }
}

/** The remembered page for the account that just signed in; it is forgotten either way. */
export function takeReturn(email: string): string | null {
  try {
    const stored = JSON.parse(globalThis.sessionStorage?.getItem(KEY) ?? 'null') as { url?: unknown; email?: unknown } | null;
    globalThis.sessionStorage?.removeItem(KEY);
    if (!stored || typeof stored.url !== 'string') return null;
    return stored.email && stored.email !== email ? null : stored.url;
  } catch {
    return null;
  }
}
