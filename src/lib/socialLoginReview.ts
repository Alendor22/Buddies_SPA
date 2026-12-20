import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { redirect } from 'next/navigation';
import { findClerkProfile } from '@/lib/clerkProfiles';
import { pendingSocialLogins, verifiedSocialLogins } from '@/lib/socialLogin';

export async function readSocialLoginReview() {
  const { userId, sessionId } = await auth();
  if (!userId) return null;
  const clerkUser = await currentUser();
  if (!clerkUser) return null;
  const primary = clerkUser.emailAddresses.find((address) => address.id === clerkUser.primaryEmailAddressId);
  if (!primary || primary.verification?.status !== 'verified') return null;

  const email = primary.emailAddress.trim().toLowerCase();
  const select = { id: true, clerkId: true, approvedSocialAccountIds: true } as const;
  const linked = await findClerkProfile(userId, sessionId);
  if (linked && !linked.sessionValid) redirect('/account/session-refresh');
  const profile = linked?.profile ?? await prisma.user.findUnique({ where: { email }, select });
  const approvedIds = linked?.approvedIds ?? profile?.approvedSocialAccountIds ?? [];
  const accounts = verifiedSocialLogins(clerkUser.externalAccounts);
  const pending = pendingSocialLogins(accounts, approvedIds);
  const hasApprovedLogin = accounts.some((account) => approvedIds.includes(account.id));
  const canRemovePending = Boolean(linked && (hasApprovedLogin || clerkUser.passwordEnabled));

  return {
    userId, email, emailAddressId: primary.id, profile, accounts, pending, canRemovePending,
    isAlias: linked?.isAlias ?? false, approvedIds,
    displayName: clerkUser.fullName?.trim() || clerkUser.username?.trim() || email.split('@')[0] || 'Buddies User',
    avatarUrl: clerkUser.imageUrl,
    conflict: Boolean(!linked && profile?.clerkId && profile.clerkId !== userId)
  };
}
