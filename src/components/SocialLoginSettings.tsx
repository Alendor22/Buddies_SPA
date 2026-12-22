'use client';

import { useClerk, useReverification, useSession, useUser } from '@clerk/nextjs';
import type { OAuthStrategy } from '@clerk/nextjs/types';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { beginAttempt, completeAttempt, inspectReturn, pendingProvider, recordAuth } from '@/lib/authRecovery';
import { useEffect, useState } from 'react';
import { confirmSocialLogin, createSocialProfile, removeUnconfirmedSocialLogins } from '@/app/account/social-login/actions';
import { socialProviderLabel, type SocialLogin, type SocialProvider } from '@/lib/socialLogin';

export default function SocialLoginSettings({ emailAddressId, email, accounts, pending, legacyLink, conflict, canRemovePending, newProfile = false, returnToMerge = false, otherAccounts = [], otherIdentityCount = 0, otherAccountsAvailable = true }: {
  emailAddressId: string;
  email: string;
  accounts: SocialLogin[];
  pending: SocialLogin[];
  legacyLink: boolean;
  conflict: boolean;
  canRemovePending: boolean;
  newProfile?: boolean;
  returnToMerge?: boolean;
  otherAccounts?: SocialLogin[];
  otherIdentityCount?: number;
  otherAccountsAvailable?: boolean;
}) {
  const { session } = useSession();
  const { user } = useUser();
  const { signOut, openUserProfile } = useClerk();
  const router = useRouter();
  const confirm = useReverification(confirmSocialLogin);
  const remove = useReverification(removeUnconfirmedSocialLogins);
  const connect = useReverification((strategy: OAuthStrategy) => user?.createExternalAccount({
    strategy, ...(strategy === 'oauth_google' ? { oidcPrompt: 'select_account' } : {}), redirectUrl: '/account/social-login'
  }));
  const [step, setStep] = useState<'intro' | 'code' | 'verified'>('intro');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const needsReview = legacyLink || pending.length > 0;

  const [retryProvider, setRetryProvider] = useState<SocialProvider | null>(null);
  useEffect(() => {
    function checkConnection() {
      const provider = pendingProvider();
      if (!provider) return;
      if (accounts.some(account => account.provider === provider)) {
        completeAttempt(provider);
        setRetryProvider(null);
      } else if (!needsReview && !conflict && !newProfile && otherAccountsAvailable) {
        const params = new URLSearchParams(window.location.search);
        inspectReturn(provider, params.has('error') || params.has('__clerk_error'));
        setRetryProvider(provider);
      }
    }
    checkConnection();
    window.addEventListener('pageshow', checkConnection);
    return () => window.removeEventListener('pageshow', checkConnection);
  }, [accounts, needsReview, conflict, newProfile, otherAccountsAvailable]);

  async function sendCode() {
    if (!session) return;
    setBusy(true);
    setError('');
    try {
      const verification = await session.startVerification({ level: 'first_factor' });
      const factor = verification.supportedFirstFactors?.find(
        (item) => item.strategy === 'email_code' && item.emailAddressId === emailAddressId
      );
      if (!factor || factor.strategy !== 'email_code') {
        setError('Email verification is unavailable. Check that email codes are enabled in Clerk.');
        return;
      }
      await session.prepareFirstFactorVerification({ strategy: 'email_code', emailAddressId });
      setStep('code');
    } catch {
      setError('Could not send the verification code. Please try again.');
    } finally { setBusy(false); }
  }

  async function verifyCode() {
    if (!session || !code.trim()) return;
    setBusy(true);
    setError('');
    try {
      const verification = await session.attemptFirstFactorVerification({ strategy: 'email_code', code: code.trim() });
      if (verification.status !== 'complete') {
        setError('Verification is incomplete. Please complete your Clerk sign-in security checks.');
        return;
      }
      await session.getToken({ skipCache: true });
      setStep('verified');
    } catch {
      setError('That code could not be verified. Try again or request a new code.');
    } finally { setBusy(false); }
  }

  async function approve() {
    setBusy(true);
    setError('');
    try {
      const result = await confirm(pending.map((account) => account.id));
      if (!result) return;
      if (!result.ok) { setError(result.error); return; }
      router.replace(returnToMerge ? '/account/merge' : '/dashboard');
      router.refresh();
    } catch {
      setError('Could not confirm the connection. Please try again.');
    } finally { setBusy(false); }
  }

  async function createProfile() {
    setBusy(true);
    setError('');
    try {
      const result = await createSocialProfile(accounts.map((account) => account.id));
      if (!result.ok) { setError(result.error); return; }
      router.replace('/dashboard');
      router.refresh();
    } catch {
      setError('Could not create the profile. Please try again.');
    } finally { setBusy(false); }
  }

  async function removePending() {
    setBusy(true);
    setError('');
    try {
      const result = await remove(pending.map((account) => account.id));
      if (!result) return;
      if (!result.ok) { setError(result.error); return; }
      await signOut({ redirectUrl: '/sign-in' });
    } catch {
      setError('Could not remove the login. Refresh your connections and try again.');
    } finally { setBusy(false); }
  }

  async function addProvider(provider: SocialProvider) {
    setBusy(true);
    setError('');
    try {
      const result = await connect(provider === 'google' ? 'oauth_google' : 'oauth_facebook');
      const url = result?.verification?.externalVerificationRedirectURL;
      if (url) {
        beginAttempt(provider, true, retryProvider === provider);
        window.location.assign(url.toString());
      }
      else if (result) { router.refresh(); }
    } catch {
      recordAuth('connection_error', provider);
      setRetryProvider(provider);
      setError('Could not connect this login. If it belongs to another Buddies profile, use Merge existing profiles below.');
    } finally { setBusy(false); }
  }

  return (
    <div className="mt-6 grid gap-4 rounded-2xl border bg-white p-6 shadow-sm">
      {newProfile ? <>
        <h2 className="text-xl font-semibold">Do you already have a Buddies profile?</h2>
        <p>Sign in with your original method to connect this login to an existing profile. You can also create a new profile.</p>
        <button type="button" disabled={busy} onClick={() => signOut({ redirectUrl: '/sign-in' })} className="rounded-lg border px-4 py-3">Sign in to existing profile</button>
        <button type="button" disabled={busy || !accounts.length} onClick={createProfile} className="rounded-lg bg-slate-900 px-4 py-3 font-medium text-white">Create new profile</button>
      </> : conflict ? <>
        <h2 className="text-xl font-semibold">Existing account found</h2>
        <p>That email belongs to a Buddies profile linked to another sign-in. Sign in with the original method to connect another login.</p>
        <button type="button" onClick={() => signOut({ redirectUrl: '/sign-in?redirect_url=%2Faccount%2Fmerge' })} className="rounded-lg border px-4 py-3">Sign in to the profile to keep</button>
        <button type="button" onClick={() => signOut({ redirectUrl: '/sign-in' })} className="rounded-lg border px-4 py-3">Sign out</button>
      </> : needsReview ? <>
        <h2 className="text-xl font-semibold">Verify your profile connection</h2>
        <p>Would you like to use {pending.length ? pending.map((account) => socialProviderLabel(account.provider)).join(' and ') : 'this sign-in'} with your existing Buddies profile?</p>
        <p className="text-sm text-slate-600">Verify your email before confirming. Your dogs and messages will stay on the existing profile.</p>
        {step === 'intro' && <button type="button" disabled={busy} onClick={sendCode} className="rounded-lg bg-slate-900 px-4 py-3 font-medium text-white">Send verification code</button>}
        {step === 'code' && <>
          <p className="text-sm">Enter the code sent to {email}.</p>
          <label className="grid gap-2 text-sm font-medium">Verification code
            <input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" className="rounded-lg border px-3 py-3 text-base" />
          </label>
          <button type="button" disabled={busy || !code.trim()} onClick={verifyCode} className="rounded-lg bg-slate-900 px-4 py-3 text-white">Verify code</button>
          <button type="button" disabled={busy} onClick={sendCode} className="underline">Send a new code</button>
        </>}
        {step === 'verified' && <>
          <button type="button" disabled={busy} onClick={approve} className="rounded-lg bg-slate-900 px-4 py-3 font-medium text-white">Confirm profile connection</button>
          {canRemovePending && <button type="button" disabled={busy} onClick={removePending} className="rounded-lg border px-4 py-3">Remove unconfirmed login and sign out</button>}
        </>}
        {pending.length > 0 && <p className="text-sm text-slate-600">To remove an unwanted login, open connected logins and remove it before signing out.</p>}
        {pending.length > 0 && <button type="button" onClick={() => openUserProfile()} className="rounded-lg border px-4 py-3">Manage connected logins</button>}
        {pending.length > 0 && <button type="button" onClick={() => router.refresh()} className="text-sm underline">Refresh connections</button>}
        <button type="button" onClick={() => signOut({ redirectUrl: '/sign-in' })} className="rounded-lg border px-4 py-3">Decline and sign out</button>
      </> : <>
        <h2 className="text-xl font-semibold">Connected logins</h2>
        {accounts.length > 0 && <ul className="grid gap-2">{accounts.map((account) => <li key={account.id}>{socialProviderLabel(account.provider)} connected</li>)}</ul>}
        {!accounts.length && !otherAccounts.length && otherAccountsAvailable && <p className="text-slate-600">No Google or Facebook login connected.</p>}
        {otherAccounts.map((account) => <p key={account.id}>{socialProviderLabel(account.provider)} connected through another verified sign-in</p>)}
        {otherIdentityCount > 0 && <p className="text-sm text-slate-600">{otherIdentityCount} additional verified sign-in profile(s) are linked. Sign in with that method to manage it.</p>}
        {!otherAccountsAvailable && <p role="alert">Other linked logins could not be checked. Refresh before connecting another login.</p>}
        {retryProvider && otherAccountsAvailable && ![...accounts, ...otherAccounts].some(account => account.provider === retryProvider) && (
          <p role="status">Connection unfinished? Select Connect {socialProviderLabel(retryProvider)} again or refresh to check your linked accounts.</p>
        )}
        {otherAccountsAvailable && (['google', 'facebook'] as const).filter((provider) => ![...accounts, ...otherAccounts].some((account) => account.provider === provider)).map((provider) => (
          <button key={provider} type="button" disabled={busy || !user} onClick={() => addProvider(provider)} className="rounded-lg border px-4 py-3 font-medium">Connect {socialProviderLabel(provider)}</button>
        ))}
        <p className="text-sm text-slate-600">Connecting a login lets you access this same Buddies profile with that provider.</p>
        <div className="grid gap-2 rounded-lg border p-4">
          <h3 className="font-semibold">Already used this login?</h3>
          <p className="text-sm text-slate-600">If Google or Facebook belongs to another existing Buddies profile, verify both profiles to combine them.</p>
          <Link href="/account/merge" className="font-medium underline">Merge existing profiles</Link>
        </div>
      </>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
