import { redirect } from 'next/navigation';
import Link from 'next/link';
import SocialLoginSettings from '@/components/SocialLoginSettings';
import { readSocialLoginReview } from '@/lib/socialLoginReview';

export const dynamic = 'force-dynamic';

export default async function SocialLoginPage() {
  const review = await readSocialLoginReview();
  if (!review) redirect('/sign-in');
  if (!review.profile) redirect('/dashboard');

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-3xl font-bold">Social sign-in</h1>
      <SocialLoginSettings
        emailAddressId={review.emailAddressId}
        email={review.email}
        accounts={review.accounts}
        pending={review.pending}
        legacyLink={!review.profile.clerkId}
        conflict={review.conflict}
        canRemovePending={review.canRemovePending}
      />
      {!review.pending.length && !review.conflict && review.profile.clerkId && (
        <Link href="/dashboard/account" className="mt-6 inline-block underline">Back to account</Link>
      )}
    </main>
  );
}
