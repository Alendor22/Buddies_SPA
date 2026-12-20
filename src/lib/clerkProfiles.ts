import { clerkClient } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

const profileSelect = {
  id: true, email: true, displayName: true, role: true, clerkId: true,
  approvedSocialAccountIds: true, sessionsValidAfter: true
} as const;

// Clerk identities remain separate at the provider. Only a verified merge can
// create an additional identity for a Buddies profile.
export async function findClerkProfile(clerkId: string, sessionId?: string | null) {
  let profile = await prisma.user.findUnique({ where: { clerkId }, select: profileSelect });
  let approvedIds = profile?.approvedSocialAccountIds ?? [];
  let isAlias = false;
  if (!profile) {
    const identity = await prisma.clerkLoginIdentity.findUnique({
      where: { clerkId },
      select: { approvedSocialAccountIds: true, user: { select: profileSelect } }
    });
    if (!identity) return null;
    profile = identity.user;
    approvedIds = identity.approvedSocialAccountIds;
    isAlias = true;
  }

  // Sessions issued before a merge must not inherit access to the other
  // profile. Check Clerk's session creation time, not a refreshed JWT's iat.
  let sessionValid = true;
  if (profile.sessionsValidAfter) {
    sessionValid = false;
    if (sessionId) {
      try {
        const session = await (await clerkClient()).sessions.getSession(sessionId);
        sessionValid = session.userId === clerkId && session.status === 'active' &&
          session.createdAt > profile.sessionsValidAfter.getTime();
      } catch {
        // Fail closed if Clerk cannot validate the session.
      }
    }
  }
  return { profile, approvedIds, isAlias, sessionValid };
}
