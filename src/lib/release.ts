// Next inlines this setting at build time. Use a separate deployment for iOS.
export const iosRelease = process.env.NEXT_PUBLIC_BUDDIES_RELEASE === 'ios-v1';

export const restricted = [
  '/dashboard/social', '/dashboard/social-map', '/dashboard/check-ins',
  '/dashboard/lost-dog-matches', '/dashboard/account/tokens', '/dashboard/account/meta',
  '/share/meta', '/api/check-ins', '/api/social-map', '/api/social/feed',
  '/api/social/packs', '/api/social/groups', '/api/social/events', '/api/social/reputation',
  '/api/buddies/group', '/api/walk-routes', '/api/maps/directions',
  '/api/recognition', '/api/account/tokens', '/api/mcp', '/api/meta', '/api/db-status'
];

export function releaseDestination(path: string, mobile = iosRelease) {
  if (!mobile) return null;
  const pathname = path.split(/[?#]/)[0].replace(/\/+$/, '');
  if (pathname === '/map' || pathname === '/find-dog') return '/dogs?view=lost';
  if (restricted.some(root => pathname === root || pathname.startsWith(root + '/'))) {
    return pathname.startsWith('/api/') ? 'disabled' : '/dashboard';
  }
  return null;
}

export function allowsChat(kind: string, mobile = iosRelease) {
  return !mobile || kind === 'DIRECT';
}

export function primaryTabs(resolvedSignedIn: boolean, pathname: string, view: string | null) {
  return [
    { label: 'Home', href: resolvedSignedIn ? '/dashboard' : '/', active: pathname === '/' || pathname === '/dashboard' },
    { label: resolvedSignedIn ? 'My Dogs' : 'Scan', href: resolvedSignedIn ? '/dogs?view=mine' : '/scanner', active: resolvedSignedIn ? pathname === '/dogs' && view === 'mine' : pathname === '/scanner' },
    { label: 'Explore', href: '/dogs?view=lost', active: pathname === '/dogs' && view === 'lost' },
    { label: resolvedSignedIn ? 'Buddies' : 'Sign in', href: resolvedSignedIn ? '/dashboard/buddies' : '/sign-in', active: /^\/dashboard\/(buddies|messages|walks)(\/|$)/.test(pathname) }
  ];
}
