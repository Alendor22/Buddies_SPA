import { createHash, randomBytes } from 'node:crypto';
import { auth, currentUser } from '@clerk/nextjs/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { findClerkProfile } from '@/lib/clerkProfiles';
import { pendingSocialLogins, verifiedSocialLogins } from '@/lib/socialLogin';

export const MERGE_LIFETIME_MS = 10 * 60 * 1000;
export const MERGE_COOKIE = process.env.NODE_ENV === 'production' ? '__Host-buddies_merge' : 'buddies_merge';

export function newMergeToken() {
  return randomBytes(32).toString('base64url');
}

export function hashMergeToken(token: string | undefined) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return createHash('sha256').update(token).digest('hex');
}

export function mergeCookieOptions() {
  return {
    httpOnly: true, secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const, path: '/', maxAge: MERGE_LIFETIME_MS / 1000
  };
}

export async function readMergeIntent() {
  const hash = hashMergeToken((await cookies()).get(MERGE_COOKIE)?.value);
  if (!hash) return null;
  const intent = await prisma.accountMergeIntent.findUnique({
    where: { tokenHash: hash },
    select: {
      tokenHash: true, primaryUserId: true, primaryClerkId: true,
      expiresAt: true, consumedAt: true,
      primaryUser: { select: { displayName: true, email: true, role: true } }
    }
  });
  if (!intent || intent.consumedAt || intent.expiresAt.getTime() <= Date.now()) return null;
  return intent;
}

// This deliberately never creates a profile or adopts one by email.
export async function readMergeActor() {
  const session = await auth();
  if (!session.userId || !session.sessionId) return { status: 'signed-out' as const };
  if (session.actor) return { status: 'unavailable' as const };
  const clerkUser = await currentUser();
  const primary = clerkUser?.emailAddresses.find((address) => address.id === clerkUser.primaryEmailAddressId);
  if (!clerkUser || !primary || primary.verification?.status !== 'verified') return { status: 'unavailable' as const };
  const linked = await findClerkProfile(session.userId, session.sessionId);
  if (!linked) return { status: 'no-profile' as const };
  if (!linked.sessionValid) return { status: 'stale-session' as const };
  const pending = pendingSocialLogins(verifiedSocialLogins(clerkUser.externalAccounts), linked.approvedIds);
  if (pending.length) return { status: 'login-review' as const };
  if (linked.profile.role !== 'OWNER' && linked.profile.role !== 'WALKER') return { status: 'unavailable' as const };
  return {
    status: 'ready' as const, userId: linked.profile.id, clerkId: session.userId,
    sessionId: session.sessionId, displayName: linked.profile.displayName, email: linked.profile.email, role: linked.profile.role
  };
}
