import { clerkClient } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { verifiedSocialLogins, type SocialLogin } from '@/lib/socialLogin';

// Read only after the caller has verified the current Clerk identity and its
// Buddies mapping. Clerk's own profile panel shows only the active identity.
export async function readOtherLinkedLogins(userId: string, primaryClerkId: string | null, activeClerkId: string) {
  const aliases = await prisma.clerkLoginIdentity.findMany({
    where: { userId }, select: { clerkId: true, approvedSocialAccountIds: true }
  });
  if (!aliases.length) return { accounts: [] as SocialLogin[], count: 0, available: true };
  const primary = await prisma.user.findUnique({
    where: { id: userId }, select: { approvedSocialAccountIds: true }
  });
  const identities = [
    ...(primaryClerkId && primary ? [{ clerkId: primaryClerkId, approvedSocialAccountIds: primary.approvedSocialAccountIds }] : []),
    ...aliases
  ].filter((identity) => identity.clerkId !== activeClerkId);

  try {
    const client = await clerkClient();
    const accounts: SocialLogin[] = [];
    for (let offset = 0; offset < identities.length; offset += 100) {
      const group = identities.slice(offset, offset + 100);
      const result = await client.users.getUserList({ userId: group.map((identity) => identity.clerkId), limit: 100 });
      for (const user of result.data) {
        const approved = group.find((identity) => identity.clerkId === user.id)?.approvedSocialAccountIds ?? [];
        accounts.push(...verifiedSocialLogins(user.externalAccounts).filter((account) => approved.includes(account.id)));
      }
      if (result.data.length !== group.length) throw new Error('A linked identity is unavailable.');
    }
    return { accounts, count: identities.length, available: true };
  } catch {
    return { accounts: [] as SocialLogin[], count: identities.length, available: false };
  }
}
