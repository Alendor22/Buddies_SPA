import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { pendingSocialLogins, verifiedSocialLogins } from '@/lib/socialLogin';

export async function readSocialLoginReview() {
  const { userId } = await auth();
  if (!userId) return null;
  const clerkUser = await currentUser();
  if (!clerkUser) return null;
  const primary = clerkUser.emailAddresses.find((address) => address.id === clerkUser.primaryEmailAddressId);
  if (!primary || primary.verification?.status !== 'verified') return null;

  const email = primary.emailAddress.trim().toLowerCase();
  const select = { id: true, clerkId: true, approvedSocialAccountIds: true } as const;
  const linked = await prisma.user.findUnique({ where: { clerkId: userId }, select });
  const profile = linked ?? await prisma.user.findUnique({ where: { email }, select });
  const accounts = verifiedSocialLogins(clerkUser.externalAccounts);
  const pending = pendingSocialLogins(accounts, profile?.approvedSocialAccountIds ?? []);
  const hasApprovedLogin = accounts.some((account) => profile?.approvedSocialAccountIds.includes(account.id));
  const canRemovePending = profile?.clerkId === userId && Boolean(hasApprovedLogin || clerkUser.passwordEnabled);

  return {
    userId, email, emailAddressId: primary.id, profile, accounts, pending, canRemovePending,
    displayName: clerkUser.fullName?.trim() || clerkUser.username?.trim() || email.split('@')[0] || 'Buddies User',
    avatarUrl: clerkUser.imageUrl,
    conflict: Boolean(profile?.clerkId && profile.clerkId !== userId)
  };
}
