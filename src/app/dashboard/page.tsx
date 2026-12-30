import { releaseNotifications } from '@/lib/releaseNotifications';
import { iosRelease } from '@/lib/release';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { UI_ROUTES } from '@/lib/uiRoutes';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ claim?: string }> }) {
  const user = await getCurrentUser();
  const { claim } = await searchParams;

  if (!user) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
        <p className="text-sm font-medium text-slate-500">Buddies Phase 2</p>
        <h1 className="mt-2 text-3xl font-bold">Account required</h1>
        <p className="mt-3 text-slate-600">Create an account or sign in to manage dog profiles, nearby activity, walks, messages, and safety alerts.</p>
        <Link href="/auth/login" className="mt-6 rounded-lg bg-slate-900 px-5 py-3 text-center font-medium text-white">Sign in</Link>
        <Link href="/auth/register" className="mt-3 rounded-lg border px-5 py-3 text-center font-medium">Create account</Link>
      </main>
    );
  }

  const dogs = await prisma.dog.findMany({
    where: { ownerId: user.id },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, slug: true, breed: true, status: true }
  });
  const dogIds = dogs.map((dog) => dog.id);

  const scope = await releaseNotifications(user.id);
  const [dogBuddyCount, incomingBuddyCount, unreadMessages, activeDogPresences] = await Promise.all([
    prisma.dogBuddy.count({ where: { OR: [{ dogAId: { in: dogIds } }, { dogBId: { in: dogIds } }] } }),
    prisma.dogBuddyRequest.count({ where: { receiverDogId: { in: dogIds }, status: 'PENDING' } }),
    prisma.notification.count({ where: { ...scope, userId: user.id, routeKey: 'messages', readAt: null } }),
    iosRelease ? Promise.resolve(0) : prisma.dogPresence.count({ where: { expiresAt: { gt: new Date() } } })
  ]).catch(() => [0, 0, 0, 0] as const);
  const lostCount = dogs.filter((dog) => dog.status !== 'SAFE').length;

  return (
    <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-10">
      <section className={iosRelease ? 'space-y-3' : 'space-y-3 sm:hidden'}>
        <h1 className="text-2xl font-bold">Home</h1>
        {dogs.filter(dog => dog.status === 'LOST').map(dog => (
          <article key={dog.id} className="rounded-xl bg-red-50 p-4 text-red-900">
            <h2 className="font-bold">{dog.name} is missing</h2>
            <Link href={`/dogs/${dog.slug}#lost-dog`} className="block py-3 underline">Recovery map and sightings</Link>
            <Link href={`${UI_ROUTES.lostReport}?dog=${encodeURIComponent(dog.slug)}`} className="block rounded-xl bg-white p-3 text-center font-semibold">Update report or mark safe</Link>
          </article>
        ))}
        <div className="grid grid-cols-2 gap-2 text-center font-medium">
          <Link className="rounded-xl bg-teal-800 p-3 text-white" href="/scanner">Scan a tag</Link>
          <Link className="rounded-xl border p-3" href="/dogs?view=lost">Found a dog?</Link>
          {dogs.length > 0 && <Link className="col-span-2 rounded-xl border border-red-200 p-3 text-red-800" href={UI_ROUTES.lostReport}>Report or update a missing dog</Link>}
          <Link className="rounded-xl border p-3" href={UI_ROUTES.messages}>Messages ({unreadMessages})</Link>
          <Link className="rounded-xl border p-3" href={UI_ROUTES.buddyRequests}>Requests ({incomingBuddyCount})</Link>
        </div>
      </section>
      {!iosRelease && <div className="hidden sm:flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">Buddies Phase 2</p>
          <h1 className="text-3xl font-bold">Dashboard</h1>
          <p className="mt-2 text-slate-600">Signed in as {user.displayName}. Manage dog profiles, nearby activity, conversations, walks, and safety.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={UI_ROUTES.addProfile} className="rounded-lg bg-slate-900 px-4 py-2 font-medium text-white">Add dog</Link>
          <Link href="/map" className="rounded-lg border border-cyan-200 bg-cyan-50 px-4 py-2 text-cyan-900">Maps</Link>
          <Link href="/dashboard/social" className="rounded-lg border border-violet-200 bg-violet-50 px-4 py-2 text-violet-950">Social</Link>
          <Link href="/find-dog" className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-sky-900">Find lost dog</Link>
        </div>
      </div>}

      {claim ? <div className={`mt-6 rounded-xl border p-4 text-sm font-medium ${claim === 'success' ? 'border-green-200 bg-green-50 text-green-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>{claim === 'success' ? 'Dog profile recovered to this account.' : claim === 'not-found' ? 'No dog profile was found for that slug or URL.' : 'Enter a dog profile slug or URL to recover it.'}</div> : null}

      {!iosRelease && <div className="hidden sm:block">
      <section className="mt-8 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <article className="rounded-2xl border bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">Profiles</p><p className="mt-2 text-3xl font-bold">{dogs.length}</p></article>
        <article className="rounded-2xl border bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">Dog buddies</p><p className="mt-2 text-3xl font-bold">{dogBuddyCount}</p></article>
        <article className="rounded-2xl border bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">Requests</p><p className="mt-2 text-3xl font-bold">{incomingBuddyCount}</p></article>
        <article className="rounded-2xl border bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">Unread chat</p><p className="mt-2 text-3xl font-bold">{unreadMessages}</p></article>
        <article className="rounded-2xl border bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">Active dogs</p><p className="mt-2 text-3xl font-bold">{activeDogPresences}</p></article>
        <article className="rounded-2xl border bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">Safety alerts</p><p className="mt-2 text-3xl font-bold">{lostCount}</p></article>
      </section>

      <section className="mt-8 rounded-2xl border border-cyan-200 bg-cyan-50 p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold text-cyan-950">Maps</h2><p className="mt-1 text-sm text-cyan-900">Open the live map, neighborhood activity, or dog check-ins from one place.</p></div><Link href="/map" className="rounded-lg bg-cyan-950 px-4 py-2 text-sm font-semibold text-white">Open live map</Link></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2"><Link href={UI_ROUTES.socialMap} className="rounded-xl border border-cyan-200 bg-white p-4"><h3 className="font-semibold text-cyan-950">Neighborhood activity</h3><p className="mt-1 text-sm text-slate-600">View active dogs, buddy halos, reports, heat activity, and route memory.</p></Link><Link href={UI_ROUTES.checkIns} className="rounded-xl border border-cyan-200 bg-white p-4"><h3 className="font-semibold text-cyan-950">Dog check-ins</h3><p className="mt-1 text-sm text-slate-600">Check dogs into parks and discover active dogs nearby.</p></Link></div>
      </section>
      <section className="mt-8 rounded-2xl border border-violet-200 bg-violet-50 p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold text-violet-950">Social</h2><p className="mt-1 text-sm text-violet-900">Manage buddy connections, packs, meetups, walks, and conversations together.</p></div><Link href="/dashboard/social" className="rounded-lg bg-violet-950 px-4 py-2 text-sm font-semibold text-white">Open Social</Link></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link href={UI_ROUTES.buddies} className="rounded-xl border border-violet-200 bg-white p-4"><h3 className="font-semibold text-violet-950">Buddy requests</h3><p className="mt-1 text-sm text-slate-600">Review requests and manage dog connections.</p></Link>
          <Link href="/dashboard/social#packs" className="rounded-xl border border-violet-200 bg-white p-4"><h3 className="font-semibold text-violet-950">Packs & meetups</h3><p className="mt-1 text-sm text-slate-600">Join groups and coordinate community events.</p></Link>
          <Link href={UI_ROUTES.walks} className="rounded-xl border border-violet-200 bg-white p-4"><h3 className="font-semibold text-violet-950">Walks & invitations</h3><p className="mt-1 text-sm text-slate-600">Plan walks and respond to invitations.</p></Link>
          <Link href={UI_ROUTES.messages} className="rounded-xl border border-violet-200 bg-white p-4"><h3 className="font-semibold text-violet-950">Conversations</h3><p className="mt-1 text-sm text-slate-600">Open direct, walk, pack, and meetup chats.</p></Link>
        </div>
      </section>
      <section className="mt-8 grid gap-4 md:grid-cols-2">
        <Link href={UI_ROUTES.lostReport} className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="text-xl font-semibold">Safety network</h2><p className="mt-2 text-sm text-slate-600">Report a lost dog, map the last-seen point, and alert trusted buddies.</p></Link>
        <Link href="/find-dog" className="rounded-2xl border border-sky-200 bg-sky-50 p-5 shadow-sm"><h2 className="text-xl font-semibold text-sky-950">Find a lost dog</h2><p className="mt-2 text-sm text-sky-900">Upload a found-dog photo for visual matching against enrolled lost-dog profiles.</p></Link>
      </section>

      </div>}
      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-2xl font-semibold">My dogs</h2><p className="mt-1 text-slate-600">Open a public profile, manage details, or show the QR page.</p></div><Link href={UI_ROUTES.addProfile} className="text-sm font-medium underline">Create another profile</Link></div>
        {dogs.length === 0 ? <div className="mt-5 grid gap-4 rounded-2xl border bg-white p-6 shadow-sm"><div><h3 className="text-xl font-semibold">No dogs added yet</h3><p className="mt-2 text-slate-600">Create your first dog profile or recover one created before account ownership was stabilized.</p></div><Link href={UI_ROUTES.addProfile} className="inline-block rounded-lg bg-slate-900 px-5 py-3 text-center font-medium text-white">Create dog profile</Link><form action="/api/dogs/claim" method="get" className="grid gap-3 rounded-xl border p-4"><h4 className="font-semibold">Recover existing profile</h4><input name="slug" placeholder="dog-slug or profile URL" className="rounded-lg border px-3 py-3 text-base" /><button className="rounded-lg border px-5 py-3 font-medium">Recover to my account</button></form></div> : <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">{dogs.map((dog) => <article key={dog.id} className="rounded-2xl border bg-white p-5 shadow-sm"><h3 className="text-xl font-semibold">{dog.name}</h3><p className="mt-1 text-slate-600">{dog.breed ?? 'Breed not listed'}</p><p className="mt-3 text-sm font-semibold">{dog.status}</p><div className="mt-5 grid grid-cols-3 gap-2 text-center text-sm"><Link href={`/dogs/${dog.slug}`} className="rounded-lg border px-3 py-2">Profile</Link><Link href={`/dogs/${dog.slug}/qr`} className="rounded-lg border px-3 py-2">QR</Link><Link href={`/dogs/edit?slug=${dog.slug}`} className="rounded-lg border px-3 py-2">Edit</Link></div></article>)}</div>}
      </section>
    </main>
  );
}
