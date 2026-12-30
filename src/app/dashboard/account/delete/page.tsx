import { redirect } from 'next/navigation';
import { requireCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';

async function requestDeletion(data: FormData) {
  'use server';
  const user = await requireCurrentUser();
  if (data.get('confirm') !== 'DELETE') return;
  await prisma.deletionRequest.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
  redirect('/dashboard/account/delete');
}

export default async function DeleteAccount() {
  const user = await requireCurrentUser();
  const pending = await prisma.deletionRequest.findUnique({ where: { userId: user.id } });
  return <main className="mx-auto max-w-lg space-y-5 p-6">
    <h1 className="text-2xl font-bold">Delete Buddies account</h1>
    <p>Deletion removes your profiles, dog IDs and records. Save copies first. Requests are reviewed and generally processed within 30 days.</p>
    <p>Apple billing continues separately. <a className="underline" href="https://apps.apple.com/account/subscriptions">Manage subscription</a></p>
    {pending ? <p role="status">Deletion requested on {pending.requestedAt.toISOString().slice(0,10)}.</p> :
      <form className="grid gap-4" action={requestDeletion}>
        <label>Type DELETE to confirm <input required pattern="DELETE" className="rounded border p-3" name="confirm"/></label>
        <button className="rounded-xl bg-red-800 p-3 text-white">Request permanent deletion</button>
      </form>}
  </main>;
}
