'use server';

import { auth, reverificationError } from '@clerk/nextjs/server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { z } from 'zod';
import type { MergeMembershipDecision } from '@/lib/accountMergeMemberships';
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

const membershipDecisionsSchema = z.array(z.object({
  kind: z.enum(['dog', 'conversation', 'group', 'event']),
  resourceId: z.string().min(1).max(256),
  primaryValue: z.string().min(1).max(64),
  sourceValue: z.string().min(1).max(64),
  value: z.string().min(1).max(64)
}));

export async function completeAccountMerge(
  expectedSourceId: string, expectedClerkId: string, archiveDirect = false,
  membershipDecisions: MergeMembershipDecision[] = []
) {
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

  const decisions = membershipDecisionsSchema.safeParse(membershipDecisions);
  if (!decisions.success) return { ok: false as const, error: 'Refresh the preview and review the membership choices.' };

  try {
    const choices = JSON.stringify(decisions.data);
    await prisma.$queryRaw`SELECT merge_buddies_profiles_v3(${intent.tokenHash}, ${actor.clerkId}, ${actor.userId}, ${archiveDirect === true}, ${choices}::jsonb) AS "userId"`;
  } catch (error) {
    // Database errors can include private record details. Return only safe messages.
    let detail = error instanceof Error ? error.message : '';
    try { detail += ' ' + JSON.stringify(error); } catch { /* Some driver errors are circular. */ }
    const reason = detail.includes('MERGE_ARCHIVE_REQUIRED') ? 'archive-required'
      : detail.includes('MERGE_BLOCK_CONFLICT') ? 'block'
        : detail.includes('MERGE_REQUEST_CONFLICT') ? 'request'
          : detail.includes('MERGE_MEMBERSHIP_REVIEW') ? 'membership-review'
            : detail.includes('MERGE_MEMBERSHIP_CHANGED') || detail.includes('MERGE_MEMBERSHIP_CONFLICT') ? 'membership'
            : detail.includes('MERGE_RELATIONSHIP_CONFLICT') ? 'relationship'
              : detail.includes('MERGE_UNKNOWN_REFERENCE') ? 'reference'
                : /23505|unique constraint|deadlock/i.test(detail) ? 'overlap'
                  : /MERGE_(EXPIRED_OR_SAME|PROFILE_CHANGED)/.test(detail) ? 'expired' : 'unknown';
    // Log only the category, never database messages or profile data.
    console.warn('Account merge stopped', { reason });
    const errors = {
      'archive-required': 'A buddy link or request connects these profiles. Refresh the preview and review the archive option.',
      block: 'A block exists between these profiles. Contact support for a safety review before merging.',
      request: 'Buddy requests involving the same third profile have different statuses. Contact support for review.',
      membership: 'Membership details changed. Refresh the preview and review the choices again.',
      'membership-review': 'A membership uses an unrecognized role or status and needs support review.',
      relationship: 'These profiles have a relationship that needs review. Contact support before merging.',
      reference: 'Some account records need a database review. Contact support before merging.',
      overlap: 'Some overlapping account records need review. Contact support before merging.',
      expired: 'The profiles or merge request changed. Start again from the profile you want to keep.',
      unknown: 'The merge could not be completed. Please try again or contact support.'
    };
    if (reason === 'unknown') {
      return { ok: false as const, error: 'We could not confirm the merge. Check Profile merge history before trying again or contact support.' };
    }
    return { ok: false as const, error: errors[reason] + ' No changes were made.' };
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
