import Link from 'next/link';
import MergeControls from '@/components/MergeControls';
import { readMergeActor, readMergeIntent } from '@/lib/accountMerge';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AccountMergePage() {
  const [actor, intent] = await Promise.all([readMergeActor(), readMergeIntent()]);
  let stage: 'start' | 'switch' | 'confirm' | 'blocked' = 'blocked';
  let message = '';
  let counts = { dogs: 0, conversations: 0 };
  let directRelationships = 0;
  let hasBlock = false;
  if (actor.status === 'ready') {
    if (!intent) stage = 'start';
    else if (actor.userId === intent.primaryUserId) stage = 'switch';
    else if (actor.role !== intent.primaryUser.role) {
      message = 'Profiles with different roles cannot be merged here. Contact support for review.';
    }
    else {
      stage = 'confirm';
      const primary = intent.primaryUserId;
      const current = actor.userId;
      const [dogs, conversations, buddies, requests, blocks] = await Promise.all([
        prisma.dog.count({ where: { ownerId: actor.userId } }),
        prisma.conversationMember.count({ where: { userId: actor.userId } }),
        prisma.buddy.count({ where: { OR: [{ userAId: primary, userBId: current }, { userAId: current, userBId: primary }] } }),
        prisma.buddyRequest.count({ where: { OR: [{ senderId: primary, receiverId: current }, { senderId: current, receiverId: primary }] } }),
        prisma.socialBlock.count({ where: { OR: [{ blockerId: primary, blockedId: current }, { blockerId: current, blockedId: primary }] } })
      ]);
      counts = { dogs, conversations };
      directRelationships = buddies + requests;
      hasBlock = blocks > 0;
    }
  } else {
    message = actor.status === 'signed-out' ? 'Sign in to the existing profile you want to verify.'
      : actor.status === 'login-review' ? 'Review this sign-in before continuing.'
        : actor.status === 'stale-session' ? 'Sign out and sign in again after the earlier merge.'
          : actor.status === 'no-profile' ? 'This sign-in has no existing Buddies profile. Sign in with the original method for an existing profile.'
            : 'This account cannot be used for a self-service merge.';
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-3xl font-bold">Merge Buddies profiles</h1>
      <p className="mt-3 text-slate-600">Verify both existing profiles before combining their Buddies data.</p>
      {stage === 'blocked' && <p className="mt-6 rounded-xl border p-4">{message}</p>}
      {actor.status === 'login-review' && <Link className="mt-3 inline-block underline" href="/account/social-login?returnTo=merge">Review sign-in</Link>}
      <MergeControls
        key={`${stage}-${intent?.primaryUserId ?? 'none'}-${actor.status === 'ready' ? actor.userId : actor.status}`}
        stage={stage}
        signedIn={actor.status !== 'signed-out'}
        primaryName={actor.status === 'ready' ? intent?.primaryUser.displayName : undefined}
        primaryEmail={actor.status === 'ready' ? intent?.primaryUser.email : undefined}
        currentName={actor.status === 'ready' ? actor.displayName : undefined}
        currentEmail={actor.status === 'ready' ? actor.email : undefined}
        sourceId={actor.status === 'ready' ? actor.userId : undefined}
        sourceClerkId={actor.status === 'ready' ? actor.clerkId : undefined}
        counts={counts}
        directRelationships={directRelationships}
        hasBlock={hasBlock}
        hasIntent={Boolean(intent)}
      />
      <Link href="/dashboard/account" className="mt-6 inline-block underline">Back to account</Link>
    </main>
  );
}
