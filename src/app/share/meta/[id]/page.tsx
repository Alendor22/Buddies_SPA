import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import SharedMeetupAction from '@/components/SharedMeetupAction';
import { enabled, origin } from '@/lib/meta/security';
import { getSharePreview } from '@/lib/meta/sharing';

export const dynamic = 'force-dynamic';
const previewFor = cache(getSharePreview);
const robots = { index: false, follow: false };

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!enabled() || !enabled('SHARING')) return { robots };
  const { id } = await params;
  const preview = await previewFor(id);
  if (!preview) return { robots };
  const url = `${origin()}/share/meta/${id}`;
  const image = preview.photoUrl || `${origin()}/icons/icon-512.png`;
  return {
    title: preview.title, description: 'View this shared Buddies preview.', robots, referrer: 'no-referrer',
    openGraph: { title: preview.title, description: 'View this shared Buddies preview.', url, type: 'website', images: [{ url: image, alt: 'Buddies preview' }] },
    twitter: { card: 'summary', title: preview.title, images: [image] }
  };
}

export default async function MetaSharePage({ params }: { params: Promise<{ id: string }> }) {
  if (!enabled() || !enabled('SHARING')) notFound();
  const { id } = await params;
  const preview = await previewFor(id);
  if (!preview) notFound();
  return <main className="mx-auto max-w-xl space-y-5 px-4 py-10">
    {preview.photoUrl && <Image src={preview.photoUrl} alt="Shared dog profile" width={640} height={360} unoptimized className="h-auto w-full rounded-2xl object-cover" />}
    <p className="text-sm font-semibold text-slate-500">Shared on Buddies</p>
    <h1 className="text-3xl font-bold">{preview.title}</h1>
    {preview.kind === 'event' && preview.startsAt && <>
      <p><time dateTime={preview.startsAt.toISOString()}>{new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(preview.startsAt)} UTC</time></p>
      {preview.locationName && <p>{preview.locationName}</p>}
      <SharedMeetupAction eventId={preview.eventId} shareId={id} upcoming={preview.upcoming} />
    </>}
    {preview.kind === 'profile' && <Link className="inline-block rounded-lg bg-slate-900 px-4 py-3 text-white" href="/dogs/new">Create your DogID</Link>}
    <p className="text-sm text-slate-600">This link is shared with permission and expires after seven days.</p>
    <Link href="/" className="inline-block underline">Explore Buddies</Link>
  </main>;
}
