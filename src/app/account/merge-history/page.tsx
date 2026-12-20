import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

function detail(value: unknown) {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
}

export default async function MergeHistoryPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');
  const records = await prisma.accountMergeRecord.findMany({
    where: { primaryUserId: user.id },
    orderBy: { createdAt: 'desc' },
    select: { id: true, createdAt: true, sourceProfile: true }
  });

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-3xl font-bold">Profile merge history</h1>
      {records.length === 0 && <p className="mt-4">No profiles have been merged into this account.</p>}
      <div className="mt-6 grid gap-4">
        {records.map((record) => {
          const profile = record.sourceProfile && typeof record.sourceProfile === 'object' && !Array.isArray(record.sourceProfile)
            ? record.sourceProfile : {};
          return (
            <article key={record.id} className="rounded-xl border p-4">
              <h2 className="font-semibold">{detail(profile.displayName) ?? 'Previous profile'}</h2>
              <p className="text-sm text-slate-600">{record.createdAt.toISOString().slice(0, 10)}</p>
              <details className="mt-3">
                <summary className="cursor-pointer underline">Previous profile details</summary>
                <dl className="mt-3 grid gap-2">
                  {[
                    ['Email', profile.email], ['Bio', profile.bio], ['City', profile.city],
                    ['Phone', profile.phone], ['Latitude', profile.latitude], ['Longitude', profile.longitude]
                  ].map(([label, value]) => detail(value) && (
                    <div key={String(label)}><dt className="font-medium">{String(label)}</dt><dd>{detail(value)}</dd></div>
                  ))}
                </dl>
              </details>
            </article>
          );
        })}
      </div>
      <Link href="/dashboard/account" className="mt-6 inline-block underline">Back to account</Link>
    </main>
  );
}
