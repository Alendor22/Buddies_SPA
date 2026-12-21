'use client';

import { SignIn, SignUp, useAuth, useClerk } from '@clerk/nextjs';
import Link from 'next/link';
import { useState } from 'react';
import AuthLoading from '@/components/AuthLoading';

export default function AuthEntryForm({ mode, returnPath }: { mode: 'sign-in' | 'sign-up'; returnPath: string }) {
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const [error, setError] = useState('');

  async function switchAccount() {
    try {
      await signOut({ redirectUrl: `/sign-in?redirect_url=${encodeURIComponent(returnPath)}` });
    } catch {
      setError('Could not sign out. Please try again.');
    }
  }

  if (isLoaded && isSignedIn) {
    return (
      <div className="grid max-w-sm gap-3 rounded-xl border bg-white p-5 text-center">
        <p>You are already signed in.</p>
        <Link href={returnPath} className="rounded-lg bg-slate-900 px-4 py-3 font-medium text-white">Continue to Buddies</Link>
        <button type="button" onClick={switchAccount} className="rounded-lg border px-4 py-3">Use a different account</button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    );
  }

  return mode === 'sign-in'
    ? <SignIn oidcPrompt="select_account" fallback={<AuthLoading />} fallbackRedirectUrl={returnPath} signUpUrl="/sign-up" />
    : <SignUp oidcPrompt="select_account" fallback={<AuthLoading />} fallbackRedirectUrl={returnPath} signInUrl="/sign-in" />;
}
