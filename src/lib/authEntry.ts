export const BUDDIES_ORIGIN = 'https://www.dogbuddies.net';

// Accept only local destinations and avoid redirecting back into the auth entry.
export function authReturnPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return '/dashboard';
  }
  try {
    const url = new URL(value, BUDDIES_ORIGIN);
    if (url.origin !== BUDDIES_ORIGIN || url.pathname.startsWith('//') || /^\/(?:sign-in|sign-up|auth)(?:\/|$)/.test(url.pathname)) return '/dashboard';
    return url.pathname + url.search + url.hash;
  } catch {
    return '/dashboard';
  }
}

// Only redirect this project's production Vercel aliases on auth pages.
// Preview deployments and API requests retain their own origins.
export function canonicalAuthUrl(url: URL, method: string, environment?: string): URL | null {
  if (!['GET', 'HEAD'].includes(method) || !/^\/(?:sign-in|sign-up)\/?$/.test(url.pathname)) return null;
  const productionAlias = url.hostname === 'buddies-lend-co.vercel.app';
  const productionDeployment = environment === 'production' && /^buddies-[a-z0-9-]+-lend-co\.vercel\.app$/.test(url.hostname);
  if (!productionAlias && !productionDeployment) return null;
  // Do not forward OAuth callbacks, tickets, or other authentication parameters
  // across origins. Only the validated return path is carried to the canonical site.
  const destination = new URL(url.pathname, BUDDIES_ORIGIN);
  const returnTo = url.searchParams.get('redirect_url');
  if (returnTo) {
    try {
      const parsed = new URL(returnTo, url.origin);
      if (parsed.origin === url.origin || parsed.origin === BUDDIES_ORIGIN) {
        destination.searchParams.set('redirect_url', authReturnPath(parsed.pathname + parsed.search + parsed.hash));
      } else {
        destination.searchParams.delete('redirect_url');
      }
    } catch { destination.searchParams.delete('redirect_url'); }
  }
  return destination;
}
