import { iosRelease } from '@/lib/release';
import { approximate } from '@/lib/safetyPoints';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import DogBuddiesPanel from '@/components/DogBuddiesPanel';
import DogWalkInvitations from '@/components/DogWalkInvitations';
import ShareBuddiesResource from '@/components/ShareBuddiesResource';
import LostDogMap from '@/components/LostDogMap';
import DogRecognitionControls from '@/components/recognition/DogRecognitionControls';
import { DOG_REID_MODEL_VERSION } from '@/lib/recognition/embeddings';
import { getAppUrl } from '@/lib/appUrl';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { enabled } from '@/lib/meta/security';

export const dynamic = 'force-dynamic';

function ageLabel(birthDate: Date | null, estimated: boolean) {
  if (!birthDate) return 'Not provided';
  const now = new Date();
  let years = now.getFullYear() - birthDate.getFullYear();
  const monthDelta = now.getMonth() - birthDate.getMonth();
  if (monthDelta < 0 || (monthDelta === 0 && now.getDate() < birthDate.getDate())) years -= 1;
  const label = years > 0 ? `${years} year${years === 1 ? '' : 's'} old` : 'Under 1 year old';
  return estimated ? `Approximately ${label.toLowerCase()}` : label;
}

export default async function DogProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const user = await getCurrentUser();
  const { slug } = await params;

  const dog = await prisma.dog.findUnique({
    where: { slug },
    select: {
      id: true,
      ownerId: true,
      publicId: true,
      slug: true,
      name: true,
      breed: true,
      status: true,
      photoUrl: true,
      birthDate: true,
      birthDateEstimated: true,
      weightLbs: true,
      gender: true,
      temperament: true,
      medicalNotes: true,
      vaccinationNotes: true,
      emergencyContact: true,
      lostSince: true,
      lastSeenLocation: true,
      lostReward: true,
      lostNotes: true,
      latitude: true,
      longitude: true,
      recognitionEnrollment: { select: { status: true, modelVersion: true } },
      spayedNeutered: true,
      friendlyDogs: true,
      friendlyCats: true,
      friendlyChildren: true,
      sightings: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, note: true, latitude: true, longitude: true, createdAt: true }
      }
    }
  });

  if (!dog) notFound();

  const isSafe = dog.status === 'SAFE';
  const recent = dog.sightings.filter(s => dog.lostSince && s.createdAt >= dog.lostSince);
  const isOwner = Boolean(user && dog.ownerId === user.id);
  const publicUrl = `${getAppUrl()}/dogs/${dog.slug}`;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/dogs" className="text-sm font-medium underline">All profiles</Link>
        <div className="flex gap-2">
          {isOwner ? <Link href={`/dogs/edit?slug=${dog.slug}`} className="rounded-lg border px-4 py-2">Edit</Link> : user ? <Link href={`/dashboard/messages?search=${encodeURIComponent(dog.name)}`} className="rounded-lg bg-slate-900 px-4 py-2 text-white">Message {dog.name}</Link> : <Link href={`/sign-in?redirect_url=${encodeURIComponent(`/dashboard/messages?search=${dog.name}`)}`} className="rounded-lg bg-slate-900 px-4 py-2 text-white">Sign in to message</Link>}
          <Link href={`/dogs/${dog.slug}/qr`} className="rounded-lg border px-4 py-2">QR page</Link>
          <Link href="/dashboard" className="rounded-lg border px-4 py-2">Dashboard</Link>
        </div>
      </div>

      <article className="overflow-hidden rounded-3xl border bg-white shadow-sm">
        <div className={`px-6 py-4 text-sm font-semibold ${isSafe ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>Safety status: {dog.status}</div>
        {dog.photoUrl ? <Image src={dog.photoUrl} alt={`${dog.name} profile`} width={896} height={288} sizes="(max-width: 896px) 100vw, 896px" priority unoptimized className="h-72 w-full object-cover" /> : <div className="flex h-72 items-center justify-center bg-slate-100 text-slate-500">No profile photo yet</div>}

        <div className="p-6 sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Public dog ID · {dog.publicId ?? dog.id}</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-4xl font-bold">{dog.name}</h1>
              <p className="mt-2 text-slate-600">{dog.breed ?? 'Breed not listed'} · {isOwner ? 'Managed by you' : 'Owner details hidden'}</p>
            </div>
            <Link href={`/dogs/${dog.slug}/qr`} className="rounded-lg bg-slate-900 px-5 py-3 font-medium text-white">Show QR Code</Link>
          </div>

          {!iosRelease && <DogRecognitionControls dogId={dog.id} dogName={dog.name} isOwner={isOwner} enrolled={dog.recognitionEnrollment?.status === 'ACTIVE' && dog.recognitionEnrollment.modelVersion === DOG_REID_MODEL_VERSION} />}

          {!isSafe ? (
            <section id="lost-dog" className="mt-6 scroll-mt-24 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900">
              <h2 className="font-semibold">Lost dog alert</h2>
              <p className="mt-2 text-sm">{dog.name} is not currently marked SAFE. Submit a sighting if you have relevant information.</p>
              <div className="mt-3 grid gap-2 text-sm">
                {isOwner && <p><strong>Last seen:</strong> {dog.lastSeenLocation ?? 'Not provided'}</p>}
                <p><strong>Lost since:</strong> {dog.lostSince ? dog.lostSince.toLocaleString() : 'Not provided'}</p>
                <p><strong>Reward/contact note:</strong> {dog.lostReward ?? 'Not provided'}</p>
                <p><strong>Notes:</strong> {dog.lostNotes ?? 'No notes provided'}</p>
                {isOwner && <p><strong>Emergency contact:</strong> {dog.emergencyContact ?? 'Not provided'}</p>}
              </div>
              {isOwner ? (
                <Link href={`/dashboard/lost/report?dog=${encodeURIComponent(dog.slug)}`} className="mt-4 block rounded-lg bg-white p-3 font-semibold">Update location or mark safe</Link>
              ) : <p className="mt-3">Map locations are approximate.</p>}
              <LostDogMap name={dog.name} lastSeenLocation={isOwner ? dog.lastSeenLocation : null}
                latitude={isOwner ? dog.latitude : approximate(dog.latitude)}
                longitude={isOwner ? dog.longitude : approximate(dog.longitude)}
                sightings={isOwner ? recent : recent.map(s => ({
                  ...s, latitude: approximate(s.latitude)!, longitude: approximate(s.longitude)!, note: null
                }))} />
              <Link href={`/dogs/${dog.slug}/sighting`} className="mt-4 inline-block rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white">Report sighting</Link>
            </section>
          ) : null}

          <section className="mt-7 grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-semibold uppercase text-slate-500">Age</p><p className="mt-1 font-medium">{ageLabel(dog.birthDate, dog.birthDateEstimated)}</p></div>
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-semibold uppercase text-slate-500">Weight</p><p className="mt-1 font-medium">{dog.weightLbs ? `${dog.weightLbs} lb` : 'Not provided'}</p></div>
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-semibold uppercase text-slate-500">Gender</p><p className="mt-1 font-medium">{dog.gender ?? 'Not provided'}</p></div>
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-semibold uppercase text-slate-500">Fixed</p><p className="mt-1 font-medium">{dog.spayedNeutered ? 'Yes' : 'No / unknown'}</p></div>
          </section>

          <section className="mt-7 grid gap-4 rounded-xl border p-4">
            <div><h2 className="font-semibold">Temperament</h2><p className="mt-1 text-slate-600">{dog.temperament ?? 'Not provided'}</p></div>
            {isOwner && <div><h2 className="font-semibold">Vaccination notes</h2><p className="mt-1 text-slate-600">{dog.vaccinationNotes ?? 'Not provided'}</p></div>}
            {isOwner && <div><h2 className="font-semibold">Medical notes</h2><p className="mt-1 text-slate-600">{dog.medicalNotes ?? 'None provided'}</p></div>}
            {isOwner ? <div><h2 className="font-semibold">Emergency contact</h2><p className="mt-1 text-slate-600">{dog.emergencyContact ?? 'Not provided'}</p></div> : null}
          </section>

          <DogBuddiesPanel dogId={dog.id} dogName={dog.name} />
          <DogWalkInvitations dogId={dog.id} dogName={dog.name} isOwner={isOwner} />

          {isOwner && !isSafe && <section className="mt-7 rounded-xl border p-4">
            <h2 className="font-semibold">Recent sightings</h2>
            <div className="mt-3 grid gap-2 text-sm text-slate-700">
              {recent.length === 0 ? <p>No sightings reported.</p> : recent.map((sighting) => <article key={sighting.id} className="rounded-lg bg-slate-50 p-3"><p className="font-medium">{sighting.latitude}, {sighting.longitude}</p><p>{sighting.note ?? 'No note provided'}</p><p className="text-xs text-slate-500">{sighting.createdAt.toLocaleString()}</p></article>)}
            </div>
          </section>}

          <section className="mt-7 rounded-xl border p-4"><h2 className="font-semibold">Share this safety profile</h2><p className="mt-2 break-all text-sm text-slate-600">{publicUrl}</p>
            {!iosRelease && isOwner && enabled() && enabled('SHARING') && <ShareBuddiesResource kind="profile" resourceId={dog.id} />}
          </section>
        </div>
      </article>
    </main>
  );
}
