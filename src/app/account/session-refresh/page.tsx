'use client';

import { useClerk } from '@clerk/nextjs';

export default function SessionRefreshPage() {
  const { signOut } = useClerk();
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-2xl font-bold">Sign in again</h1>
      <p className="my-4">Your profile’s login access changed. Sign in again to continue securely.</p>
      <button type="button" className="rounded-lg bg-slate-900 px-4 py-3 text-white"
        onClick={() => signOut({ redirectUrl: '/sign-in' })}>Sign out and continue</button>
    </main>
  );
}
