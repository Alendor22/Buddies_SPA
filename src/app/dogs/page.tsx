import SafetyMap from '@/components/SafetyMap';
import { safetyPoints } from '@/lib/safetyPoints';
import Image from 'next/image';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function DogsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await getCurrentUser();
  const { view } = await searchParams;
  const mine = view === 'mine';
  const lost = view === 'lost';
  if (mine && !user) {
    return <main className="p-6"><Link href="/sign-in?redirect_url=%2Fdogs%3Fview%3Dmine">Sign in to see your dogs</Link></main>;
  }
  const dogs = await prisma.dog.findMany({
    where: mine && user ? { ownerId: user.id } : lost ? { status: 'LOST' } : {},
    orderBy: lost ? { lostSince: 'desc' } : { createdAt: 'desc' },
    take: mine ? undefined : 50,
    select: { id: true, ownerId: true, name: true, slug: true, breed: true, status: true, photoUrl: true,
      latitude: lost, longitude: lost, lostSince: lost,
      sightings: lost ? {
        orderBy: { createdAt: 'desc' }, take: 3,
        select: { latitude: true, longitude: true, createdAt: true }
      } : false
    }
  });

  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">{mine ? 'Buddies' : 'Buddies public dog directory'}</p>
          <h1 className="text-3xl font-bold">{mine ? 'My dogs' : lost ? 'Missing dogs' : 'Dogs'}</h1>
          <p className="mt-2 text-slate-600">{mine ? 'Manage profiles and tags.' : lost ? 'Showing up to 50 recent reports. Open a profile to check the details before sending a sighting.' : 'Browse public dog profiles. Profile management remains limited to the owning account.'}</p>
        </div>
        <Link href={user ? '/dashboard' : '/auth/login'} className="rounded-lg border px-4 py-2">{user ? 'Dashboard' : 'Sign in'}</Link>
      </div>

      {mine && <Link className="mt-4 inline-block rounded-xl bg-slate-900 p-3 text-white" href="/dogs/new">Add dog</Link>}
      {lost && <Link className="mt-4 inline-block rounded-xl border p-3" href="/scanner">Scan a tag</Link>}
      {lost && dogs.length > 0 && <SafetyMap points={dogs.flatMap(safetyPoints)} />}
      {lost && !dogs.length ? <p className="mt-6">No missing dogs listed right now.</p> : dogs.length === 0 ? (
        <section className="mt-8 rounded-2xl border bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">No dog profiles yet</h2>
          <p className="mt-2 text-slate-600">Create the first public dog profile.</p>
          {!mine && <Link href={user ? '/dogs/new' : '/auth/register'} className="mt-5 inline-block rounded-lg bg-slate-900 px-5 py-3 font-medium text-white">{user ? 'Add dog' : 'Create account'}</Link>}
        </section>
      ) : (
        <section className="mt-8 grid gap-4 md:grid-cols-2">
          {dogs.map((dog) => {
            const isOwner = Boolean(user && dog.ownerId === user.id);
            return (
              <article key={dog.id} className="rounded-2xl border bg-white p-6 shadow-sm">
                <Link href={`/dogs/${dog.slug}`} className="flex items-center gap-4">
                  {dog.photoUrl ? <Image src={dog.photoUrl} alt={`${dog.name} profile`} width={64} height={64} unoptimized className="h-16 w-16 shrink-0 rounded-full object-cover" /> : <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-900 text-2xl text-white">🐶</div>}
                  <div><h2 className="text-xl font-semibold">{dog.name}</h2><p className="mt-1 text-slate-600">{dog.breed ?? 'Breed not listed'} · {dog.status}</p></div>
                </Link>
                <div className={`mt-5 grid gap-2 text-center text-sm ${isOwner ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  <Link href={`/dogs/${dog.slug}`} className="rounded-lg border px-3 py-2">Profile</Link>
                  {mine && <Link href={`/dogs/${dog.slug}/qr`} className="rounded-lg border p-3">Show QR</Link>}
                  {lost && !isOwner ? <Link className="rounded-lg bg-teal-800 p-3 text-white" href={`/dogs/${dog.slug}/sighting`}>Report sighting</Link> : isOwner ? <Link href={`/dogs/edit?slug=${encodeURIComponent(dog.slug)}`} className="rounded-lg border px-3 py-2">Edit</Link> : <Link href={user ? `/dashboard/messages?search=${encodeURIComponent(dog.name)}` : `/sign-in?redirect_url=${encodeURIComponent(`/dashboard/messages?search=${dog.name}`)}`} className="rounded-lg bg-slate-900 px-3 py-2 text-white">Message {dog.name}</Link>}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
