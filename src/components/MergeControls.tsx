'use client';

import { useClerk, useReverification } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { cancelAccountMerge, completeAccountMerge, startAccountMerge } from '@/app/account/merge/actions';
import { membershipKey, type MergeMembershipConflict, type MergeMembershipDecision } from '@/lib/accountMergeMemberships';

type Props = {
  stage: 'start' | 'switch' | 'confirm' | 'blocked';
  signedIn: boolean;
  primaryName?: string;
  primaryEmail?: string;
  currentName?: string;
  currentEmail?: string;
  sourceId?: string;
  sourceClerkId?: string;
  counts: { dogs: number; conversations: number };
  directRelationships?: number;
  hasBlock?: boolean;
  memberships: MergeMembershipConflict[];
  hasIntent: boolean;
};

export default function MergeControls(props: Props) {
  const { signOut } = useClerk();
  const router = useRouter();
  const start = useReverification(startAccountMerge);
  const complete = useReverification(completeAccountMerge);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [archiveDirect, setArchiveDirect] = useState(false);
  const [membershipChoices, setMembershipChoices] = useState<Record<string, string>>({});
  const decisions: MergeMembershipDecision[] = props.memberships.flatMap((conflict) => {
    const value = membershipChoices[membershipKey(conflict)];
    if (!conflict.reviewable || (value !== conflict.primaryValue && value !== conflict.sourceValue)) return [];
    const { kind, resourceId, primaryValue, sourceValue } = conflict;
    return [{ kind, resourceId, primaryValue, sourceValue, value }];
  });
  const membershipsReviewed = decisions.length === props.memberships.length;

  async function run(action: () => Promise<{ ok: boolean; error?: string } | undefined>, after: () => void) {
    setBusy(true);
    setError('');
    try {
      const result = await action();
      if (!result) return;
      if (!result.ok) { setError(result.error ?? 'Please try again.'); return; }
      after();
    } catch {
      setError('The request could not be completed. Please try again.');
    } finally { setBusy(false); }
  }

  async function switchProfile() {
    setBusy(true);
    try {
      await signOut({ redirectUrl: '/sign-in?redirect_url=%2Faccount%2Fmerge' });
    } catch {
      setError('Could not sign out. Please try again.');
      setBusy(false);
    }
  }

  const button = 'rounded-lg bg-slate-900 px-4 py-3 font-medium text-white disabled:opacity-50';
  const secondary = 'rounded-lg border px-4 py-3 font-medium disabled:opacity-50';
  return (
    <section className="mt-6 grid gap-4 rounded-2xl border bg-white p-6 shadow-sm">
      {props.stage === 'start' && <>
        <h2 className="text-xl font-semibold">1. Verify the profile to keep</h2>
        <p>{props.currentName} · {props.currentEmail}</p>
        <p className="text-sm text-slate-600">You will sign in to the other existing profile next. This profile will keep its name and details. Privacy settings will be combined conservatively.</p>
        <button className={button} disabled={busy} onClick={() => run(start, () => router.refresh())}>Verify and start merge</button>
      </>}
      {props.stage === 'switch' && <>
        <h2 className="text-xl font-semibold">2. Verify the other profile</h2>
        <p>First profile verified · {props.primaryName}</p>
        <p>Sign out and sign in to the other existing Buddies profile within 10 minutes.</p>
        <button className={button} disabled={busy} onClick={switchProfile}>Sign out to verify second profile</button>
      </>}
      {props.stage === 'confirm' && <>
        <h2 className="text-xl font-semibold">3. Confirm the merge</h2>
        <p><strong>Keep</strong> · {props.primaryName} · {props.primaryEmail}</p>
        <p><strong>Combine</strong> · {props.currentName} · {props.currentEmail}</p>
        <p>{props.counts.dogs} dogs and {props.counts.conversations} conversations on the second profile.</p>
        <p className="text-sm text-slate-600">Both logins will open the combined profile. Existing sessions will need to sign in again. API tokens for both profiles and dog share links and Meta connections from the second profile will be disabled. The second profile’s details will be retained in merge history.</p>
        <p className="text-sm text-slate-600">Duplicate buddy requests with the same status will be archived in merge history.</p>
        {props.memberships.length > 0 && (
          <fieldset className="grid gap-4 rounded-lg border p-4">
            <legend className="px-1 font-semibold">Review overlapping memberships</legend>
            <p className="text-sm text-slate-600">Choose which existing role or event response the combined profile should keep. Roles can grant access to shared records. Your choices will be saved in merge history.</p>
            {props.memberships.map((conflict) => {
              const key = membershipKey(conflict);
              const label = { dog: 'Dog', conversation: 'Conversation', group: 'Group', event: 'Event' }[conflict.kind];
              return (
                <div key={key} className="grid gap-2">
                  <p className="font-medium">{label} · {conflict.label}</p>
                  {conflict.reviewable ? (
                    <label className="grid gap-1 text-sm">
                      <span>Keep for the combined profile</span>
                      <select className="min-h-12 rounded-lg border bg-white px-3" value={membershipChoices[key] ?? ''} required
                        onChange={(event) => setMembershipChoices((previous) => ({ ...previous, [key]: event.target.value }))}>
                        <option value="">Choose a value</option>
                        <option value={conflict.primaryValue}>First profile · {conflict.primaryValue.replaceAll('_', ' ')}</option>
                        <option value={conflict.sourceValue}>Second profile · {conflict.sourceValue.replaceAll('_', ' ')}</option>
                      </select>
                    </label>
                  ) : <p role="alert" className="text-sm text-red-700">This role or status needs support review.</p>}
                </div>
              );
            })}
          </fieldset>
        )}
        {props.hasBlock && <p role="alert" className="text-sm text-red-700">A block exists between these profiles. Contact support for a safety review before merging.</p>}
        {Boolean(props.directRelationships) && !props.hasBlock && (
          <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
            <input type="checkbox" className="mt-1" checked={archiveDirect} onChange={(event) => setArchiveDirect(event.target.checked)} />
            <span>Archive the buddy links and requests between these two profiles. They would become self-links after merging.</span>
          </label>
        )}
        <button className={button} disabled={busy || !props.sourceId || !props.sourceClerkId || props.hasBlock || !membershipsReviewed || (Boolean(props.directRelationships) && !archiveDirect)}
          onClick={() => run(() => complete(props.sourceId!, props.sourceClerkId!, archiveDirect, decisions), () => {
            void Promise.resolve(signOut({ redirectUrl: '/sign-in' }))
              .catch(() => router.replace('/account/session-refresh'));
          })}>Verify and merge profiles</button>
        <button type="button" className="text-sm underline" disabled={busy} onClick={() => { setArchiveDirect(false); setMembershipChoices({}); setError(''); router.refresh(); }}>Refresh preview</button>
      </>}
      {props.stage === 'blocked' && props.signedIn &&
        <button className={secondary} disabled={busy} onClick={switchProfile}>Sign out to choose a profile</button>}
      {props.stage === 'blocked' && !props.signedIn &&
        <button className={button} onClick={() => router.push('/sign-in?redirect_url=%2Faccount%2Fmerge')}>Sign in</button>}
      {props.hasIntent && <button className={secondary} disabled={busy}
        onClick={() => run(cancelAccountMerge, () => router.refresh())}>Cancel merge</button>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>
  );
}
