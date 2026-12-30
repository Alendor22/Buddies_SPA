import { iosRelease } from '@/lib/release';
import AuthEntryForm from '@/components/AuthEntryForm';
import { authReturnPath } from '@/lib/authEntry';
import { redirectSignedInAuthEntry } from '@/lib/authEntryServer';

export default async function SignInPage({ params, searchParams }: {
  params: Promise<{ 'sign-in'?: string[] }>;
  searchParams: Promise<{ redirect_url?: string | string[]; method?: string | string[] }>;
}) {
  const [route, query] = await Promise.all([params, searchParams]);
  await redirectSignedInAuthEntry(route['sign-in'], query.redirect_url);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-50 px-4 py-10">
      <AuthEntryForm mode="sign-in" lockEmail={iosRelease} emailOnly={iosRelease || query.method === 'email'} returnPath={authReturnPath(query.redirect_url)} />
      {!iosRelease && <p className="max-w-md text-center text-sm text-slate-600">Already have a Buddies profile? Sign in with your original method, then connect Google or Facebook in Account settings.</p>}
    </main>
  );
}
