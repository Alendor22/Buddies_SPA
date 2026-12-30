import { releaseDestination } from '@/lib/release';
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { getClerkPublishableKey } from '@/lib/clerkConfig';
import { canonicalAuthUrl } from '@/lib/authEntry';

const isProtectedRoute = createRouteMatcher([
  '/dashboard(.*)',
  '/dogs/new(.*)',
  '/dogs/edit(.*)',
  '/logout(.*)'
]);

const legacyAuthRoutes: Record<string, string> = {
  '/auth/login': '/sign-in',
  '/auth/register': '/sign-up',
  '/auth/forgot-password': '/sign-in',
  '/auth/reset-password': '/sign-in',
  '/auth/check-email': '/sign-in',
  '/auth/register/confirm': '/sign-up',
  '/auth/verify-email': '/sign-in',
  '/auth/signed-out': '/'
};

export default clerkMiddleware(async (auth, request) => {
  const destination = releaseDestination(request.nextUrl.pathname);
  if (destination) {
    if (destination === 'disabled' || !['GET', 'HEAD'].includes(request.method)) {
      return NextResponse.json({ error: 'Unavailable in this release.' }, { status: 404 });
    }
    return NextResponse.redirect(new URL(destination, request.url));
  }
  const canonical = canonicalAuthUrl(new URL(request.url), request.method, process.env.VERCEL_ENV);
  if (canonical) return NextResponse.redirect(canonical);
  const replacement = legacyAuthRoutes[request.nextUrl.pathname];
  if (replacement) {
    return NextResponse.redirect(new URL(replacement, request.url));
  }

  if (isProtectedRoute(request)) {
    const signIn = new URL('/sign-in', request.url);
    signIn.searchParams.set('redirect_url', request.nextUrl.pathname + request.nextUrl.search);
    await auth.protect({ unauthenticatedUrl: signIn.href });
  }
}, {
  publishableKey: getClerkPublishableKey()
});

export const config = {
  matcher: [
    // Health must remain reachable when Clerk itself is misconfigured so readiness
    // probes can return the intended structured 503 instead of failing in middleware.
    '/((?!api/health(?:/|$)|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?|ttf)$).*)'
  ]
};
