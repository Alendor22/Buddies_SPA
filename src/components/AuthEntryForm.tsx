'use client';

import { SignIn, SignUp, useAuth, useClerk } from '@clerk/nextjs';
import Link from 'next/link';
import { beginAttempt, entryUrl, inspectReturn } from '@/lib/authRecovery';
import { useEffect, useState } from 'react';
import AuthLoading from '@/components/AuthLoading';

export default function AuthEntryForm({ mode, returnPath, emailOnly = false, lockEmail = false }: { lockEmail?: boolean; emailOnly?: boolean; mode: 'sign-in' | 'sign-up'; returnPath: string }) {
  const { isLoaded, isSignedIn } = useAuth();
  const clerk = useClerk();
  const { signOut } = clerk;
  const [interrupted, setInterrupted] = useState(false);

  useEffect(() => {
    if (!isLoaded || isSignedIn) return;
    function checkReturn() {
      const url = new URL(window.location.href);
      const callbackError = url.searchParams.has('error') || url.searchParams.has('__clerk_error');
      // Nested routes can be active Clerk verification or callback steps.
      if (callbackError || url.pathname.replace(/\/$/, '') === '/' + mode) {
        setInterrupted(inspectReturn(mode, callbackError));
      }
    }
    checkReturn();
    window.addEventListener('pageshow', checkReturn);
    return () => window.removeEventListener('pageshow', checkReturn);
  }, [isLoaded, isSignedIn, mode]);

  const [error, setError] = useState('');

  function restart(email: boolean) {
    if (!isLoaded || isSignedIn) return;
    if (clerk.session || !clerk.client) {
      setError('Your session changed. Reload the page to continue.');
      return;
    }
    try {
      clerk.client.resetSignIn();
      clerk.client.resetSignUp();
      beginAttempt(mode, false, true);
      window.location.replace(entryUrl(mode, returnPath, email));
    } catch {
      setError('Could not restart. Reload the page and try again.');
    }
  }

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

  const appearance = {
    elements: {
      socialButtonsRoot: emailOnly ? { display: 'none' } : 'buddies-social',
      dividerRow: emailOnly ? { display: 'none' } : ''
    }
  };

  return (
    <div className="grid w-full max-w-md justify-items-center gap-3">
      {isLoaded && (
        <section aria-label="Sign-in help" className="w-full rounded-xl border bg-white p-4 text-sm">
          {interrupted && <p role="status" className="mb-2">Didn’t finish? Start again or use your email address.</p>}
          {emailOnly && <p className="mb-2">Enter your email below and follow the verification steps.</p>}
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => restart(lockEmail)} className="rounded-lg border px-3 py-2">
              {emailOnly && !lockEmail ? 'Show all sign-in options' : mode === 'sign-in' ? 'Restart sign-in' : 'Restart registration'}
            </button>
            {!emailOnly && <button type="button" onClick={() => restart(true)} className="rounded-lg border px-3 py-2">Continue with email</button>}
          </div>
          {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
        </section>
      )}
      <div className="grid w-full min-w-0 justify-items-center" onSubmitCapture={() => beginAttempt(mode, false)}
        onClickCapture={event => {
          if (event.target instanceof Element && event.target.closest('.buddies-social button')) {
            beginAttempt(mode, true);
          }
        }}>
        {mode === 'sign-in'
          ? <SignIn appearance={appearance} oidcPrompt="select_account" fallback={<AuthLoading />} fallbackRedirectUrl={returnPath} signUpUrl={entryUrl('sign-up', returnPath, emailOnly)} />
          : <SignUp appearance={appearance} oidcPrompt="select_account" fallback={<AuthLoading />} fallbackRedirectUrl={returnPath} signInUrl={entryUrl('sign-in', returnPath, emailOnly)} />}
      </div>
    </div>
  );
}
