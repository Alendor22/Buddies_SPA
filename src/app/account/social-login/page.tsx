import { redirect } from 'next/navigation';
import Link from 'next/link';
import SocialLoginSettings from '@/components/SocialLoginSettings';
import { readSocialLoginReview } from '@/lib/socialLoginReview';
import { readOtherLinkedLogins } from '@/lib/linkedSocialLogins';

export const dynamic = 'force-dynamic';

export default async function SocialLoginPage({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  const returnToMerge = (await searchParams).returnTo === 'merge';
  const review = await readSocialLoginReview();
  if (!review) redirect('/sign-in');
  if (!review.profile && !review.accounts.length) redirect('/dashboard');
  const linked = review.profile && !review.conflict && !review.pending.length &&
    (review.isAlias || review.profile.clerkId === review.userId)
    ? await readOtherLinkedLogins(review.profile.id, review.profile.clerkId, review.userId)
    : undefined;

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-3xl font-bold">Social sign-in</h1>
      <SocialLoginSettings
        emailAddressId={review.emailAddressId}
        email={review.email}
        accounts={review.accounts}
        pending={review.pending}
        newProfile={!review.profile}
        legacyLink={Boolean(review.profile && !review.profile.clerkId)}
        conflict={review.conflict}
        canRemovePending={review.canRemovePending}
        returnToMerge={returnToMerge}
        otherAccounts={linked?.accounts}
        otherIdentityCount={linked?.count}
        otherAccountsAvailable={linked?.available}
      />
      {review.profile?.clerkId && !review.pending.length && !review.conflict && (
        <Link href="/dashboard/account" className="mt-6 inline-block underline">Back to account</Link>
      )}
      <Link href="/account/merge" className="mt-6 block underline">Merge two existing profiles</Link>
    </main>
  );
}
