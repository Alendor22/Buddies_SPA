'use client';

import { useState } from 'react';

export default function ShareBuddiesResource({ kind, resourceId }: {
  kind: 'profile' | 'walk' | 'event'; resourceId: string;
}) {
  const [consent, setConsent] = useState(false);
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function createLink() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/meta/share', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, resourceId, consent: true, previewConsent: true })
      });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error ?? 'Could not create a share link.');
      setUrl(result.url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not create a share link.');
    } finally { setBusy(false); }
  }
  async function shareLink() {
    try {
      if (navigator.share) await navigator.share({ title: 'Buddies', url });
      else { await navigator.clipboard.writeText(url); setMessage('Link copied.'); }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) setMessage('Could not share. Copy the link below.');
    }
  }
  return <div className="mt-3 grid gap-3 rounded-xl border p-3">
    {!url ? <>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
        <span>Make {kind === 'event' ? 'the meetup title, date and location name' : kind === 'profile' ? 'the dog name and profile photo' : 'the walk’s dog name'} public for seven days. Private contact and medical details are excluded.</span>
      </label>
      <button type="button" disabled={!consent || busy} onClick={() => void createLink()}
        className="w-fit rounded-lg border px-3 py-2 font-medium disabled:opacity-50">Create public share link</button>
    </> : <>
      <a className="w-fit rounded-lg bg-slate-900 px-3 py-2 text-white" href={`https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: url })}`} target="_blank" rel="noopener noreferrer">Share on Facebook</a>
      <a className="w-fit rounded-lg border px-3 py-2" href={`https://wa.me/?${new URLSearchParams({ text: url })}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
      <button type="button" onClick={() => void shareLink()} className="w-fit rounded-lg border px-3 py-2">Share or copy link</button>
      <input aria-label="Public share link" readOnly value={url} onFocus={event => event.target.select()} className="w-full rounded border px-2 py-2 text-sm" />
      <p className="text-sm text-slate-600">Revoke this link in Account → Meta connections.</p>
    </>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </div>;
}
