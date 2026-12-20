'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function SharedMeetupAction({ eventId, shareId, upcoming }: {
  eventId: string; shareId: string; upcoming: boolean;
}) {
  const [status, setStatus] = useState<'idle' | 'busy' | 'sign-in' | 'joined'>('idle');
  const [error, setError] = useState('');
  async function join() {
    setStatus('busy');
    setError('');
    try {
      const response = await fetch('/api/social/events', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'join', eventId, shareId })
      });
      if (response.status === 401) { setStatus('sign-in'); return; }
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Could not join the meetup.');
      setStatus('joined');
    } catch (reason) {
      setStatus('idle');
      setError(reason instanceof Error ? reason.message : 'Could not join the meetup.');
    }
  }
  if (!upcoming) return <p className="text-sm text-slate-600">This meetup has already started.</p>;
  if (status === 'joined') return <p role="status">You are going. <Link href="/dashboard/social#events" className="underline">Open Buddies meetups</Link></p>;
  const returnPath = `/share/meta/${shareId}`;
  return <div className="grid gap-3">
    {status === 'sign-in' ? <>
      <p role="status">Sign in or create an account to RSVP, then select Join meetup.</p>
      <Link className="w-fit rounded-lg bg-slate-900 px-4 py-2 text-white" href={`/sign-in?${new URLSearchParams({ redirect_url: returnPath })}`}>Sign in</Link>
      <Link className="w-fit underline" href={`/sign-up?${new URLSearchParams({ redirect_url: returnPath })}`}>Create an account</Link>
    </> : <button type="button" disabled={status === 'busy'} onClick={() => void join()}
      className="w-fit rounded-lg bg-slate-900 px-4 py-3 font-medium text-white disabled:opacity-50">{status === 'busy' ? 'Joining…' : 'Join meetup'}</button>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </div>;
}
