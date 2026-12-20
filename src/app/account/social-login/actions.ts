'use server';

import { auth, clerkClient, reverificationError } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { readSocialLoginReview } from '@/lib/socialLoginReview';
import { sameSocialLoginIds } from '@/lib/socialLogin';
import { revalidatePath } from 'next/cache';

export async function confirmSocialLogin(expectedIds: string[]) {
  const session = await auth();
  if (!session.userId) return { ok: false as const, error: 'Sign in again to continue.' };
  if (!session.has({ reverification: 'strict' })) return reverificationError('strict');

  const review = await readSocialLoginReview();
  if (!review?.profile || review.conflict) {
    return { ok: false as const, error: 'This profile cannot be connected here. Sign in with its original account.' };
  }
  if (!sameSocialLoginIds(expectedIds, review.pending.map((account) => account.id))) {
    return { ok: false as const, error: 'Your connections changed. Refresh and try again.' };
  }
  if (review.profile.clerkId && !review.pending.length) return { ok: true as const };

  const approvedIds = [...new Set([...review.approvedIds, ...expectedIds])];
  const updated = review.isAlias ? await prisma.clerkLoginIdentity.updateMany({
    where: { clerkId: review.userId, userId: review.profile.id, approvedSocialAccountIds: { equals: review.approvedIds } },
    data: { approvedSocialAccountIds: { set: approvedIds } }
  }) : await prisma.user.updateMany({
    where: {
      id: review.profile.id,
      clerkId: review.profile.clerkId,
      approvedSocialAccountIds: { equals: review.profile.approvedSocialAccountIds }
    },
    data: {
      clerkId: review.userId,
      approvedSocialAccountIds: { set: approvedIds }
    }
  });
  if (updated.count !== 1) return { ok: false as const, error: 'Your profile changed. Refresh and try again.' };
  revalidatePath('/dashboard');
  return { ok: true as const };
}

// Removing a connection is offered only when another sign-in method remains.
export async function removeUnconfirmedSocialLogins(expectedIds: string[]) {
  const session = await auth();
  if (!session.userId) return { ok: false as const, error: 'Sign in again to continue.' };
  if (!session.has({ reverification: 'strict' })) return reverificationError('strict');

  const review = await readSocialLoginReview();
  if (!review?.profile || review.conflict || !review.canRemovePending || !review.pending.length ||
      !sameSocialLoginIds(expectedIds, review.pending.map((account) => account.id))) {
    return { ok: false as const, error: 'Connections changed or no other sign-in method is available. Refresh and try again.' };
  }

  const client = await clerkClient();
  const results = await Promise.allSettled(review.pending.map((account) =>
    client.users.deleteUserExternalAccount({ userId: review.userId, externalAccountId: account.id })
  ));
  if (results.some((result) => result.status === 'rejected')) {
    return { ok: false as const, error: 'Some logins could not be removed. Refresh your connections and try again.' };
  }
  revalidatePath('/dashboard');
  return { ok: true as const };
}

// The first social sign-in asks whether to create a profile or return to an existing one.
export async function createSocialProfile(expectedIds: string[]) {
  const review = await readSocialLoginReview();
  if (!review || review.profile || !review.accounts.length ||
      !sameSocialLoginIds(expectedIds, review.accounts.map((account) => account.id))) {
    return { ok: false as const, error: 'Your account changed or an existing profile was found. Refresh and try again.' };
  }
  try {
    await prisma.user.create({
      data: {
        clerkId: review.userId, email: review.email, displayName: review.displayName,
        avatarUrl: review.avatarUrl, emailVerifiedAt: new Date(),
        approvedSocialAccountIds: review.accounts.length === 1 ? expectedIds : []
      }
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return { ok: false as const, error: 'An existing profile was found. Refresh and try again.' };
    }
    throw error;
  }
  revalidatePath('/dashboard');
  return { ok: true as const };
}
