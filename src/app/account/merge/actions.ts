'use server';

import { auth, reverificationError } from '@clerk/nextjs/server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import {
  hashMergeToken, MERGE_COOKIE, MERGE_LIFETIME_MS, mergeCookieOptions,
  newMergeToken, readMergeActor, readMergeIntent
} from '@/lib/accountMerge';

const unavailable = { ok: false as const, error: 'Sign in to an eligible, verified profile to continue.' };

export async function startAccountMerge() {
  const session = await auth();
  if (!session.userId || !session.sessionId || session.actor) return unavailable;
  if (!session.has({ reverification: 'strict_mfa' })) return reverificationError('strict_mfa');
  const actor = await readMergeActor();
  if (actor.status !== 'ready') return unavailable;

  const token = newMergeToken();
  const tokenHash = hashMergeToken(token)!;
  const store = await cookies();
  const previous = hashMergeToken(store.get(MERGE_COOKIE)?.value);
  if (previous) await prisma.accountMergeIntent.deleteMany({ where: { tokenHash: previous } });
  await prisma.accountMergeIntent.create({
    data: {
      tokenHash, primaryUserId: actor.userId, primaryClerkId: actor.clerkId,
      primarySessionId: actor.sessionId, expiresAt: new Date(Date.now() + MERGE_LIFETIME_MS)
    }
  });
  store.set(MERGE_COOKIE, token, mergeCookieOptions());
  return { ok: true as const };
}

export async function completeAccountMerge(expectedSourceId: string, expectedClerkId: string) {
  const session = await auth();
  if (!session.userId || !session.sessionId || session.actor) return unavailable;
  if (!session.has({ reverification: 'strict_mfa' })) return reverificationError('strict_mfa');
  const intent = await readMergeIntent();
  if (!intent) return { ok: false as const, error: 'The merge request expired. Start again with the profile you want to keep.' };
  const actor = await readMergeActor();
  if (actor.status !== 'ready' || actor.clerkId !== expectedClerkId || actor.userId !== expectedSourceId ||
      actor.userId === intent.primaryUserId || actor.clerkId === intent.primaryClerkId) {
    return { ok: false as const, error: 'The second profile changed or is the same as the first. Sign in again to the other profile.' };
  }

  try {
    await prisma.$queryRaw`SELECT merge_buddies_profiles(${intent.tokenHash}, ${actor.clerkId}, ${actor.userId}) AS "userId"`;
  } catch (error) {
    // Database errors can include private record details. Return only safe messages.
    const detail = error instanceof Error ? error.message : '';
    const conflict = /MERGE_(MEMBERSHIP|RELATIONSHIP|UNKNOWN_REFERENCE)|23505|unique constraint|deadlock/i.test(detail);
    const expired = /MERGE_(EXPIRED_OR_SAME|PROFILE_CHANGED)/.test(detail);
    return {
      ok: false as const,
      error: conflict
        ? 'Some overlapping account records need review. No changes were made. Contact support before trying again.'
        : expired
          ? 'The profiles or merge request changed. Start again from the profile you want to keep.'
          : 'The merge could not be completed. No changes were made. Please try again or contact support.'
    };
  }
  (await cookies()).delete(MERGE_COOKIE);
  revalidatePath('/dashboard', 'layout');
  return { ok: true as const };
}

export async function cancelAccountMerge() {
  const store = await cookies();
  const hash = hashMergeToken(store.get(MERGE_COOKIE)?.value);
  if (hash) await prisma.accountMergeIntent.deleteMany({ where: { tokenHash: hash } });
  store.delete(MERGE_COOKIE);
  return { ok: true as const };
}
