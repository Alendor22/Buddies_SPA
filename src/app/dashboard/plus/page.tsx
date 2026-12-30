import Link from 'next/link';
import { requireCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { accountAccess } from '@/lib/billing/service';
import Store from './Store';
import { save, remove } from './actions';

const tools = { healthReminders: 'Calendar reminder', documentStorage: 'Private PDF', caregiverAccess: 'Temporary care note' };
const panel = 'grid gap-3 rounded-2xl border bg-white p-5';
const field = 'min-w-0 rounded-lg border p-3';
export default async function Plus({ searchParams }: { searchParams: Promise<{error?: string}> }) {
  const user = await requireCurrentUser();
  const { error } = await searchParams;
  const [access, dogs, items, shared] = await Promise.all([
    accountAccess(user.id).catch(() => null),
    prisma.dog.findMany({ where: { ownerId: user.id }, select: { id: true, name: true } }),
    prisma.careItem.findMany({ where: { ownerId: user.id }, orderBy: { due: 'asc' },
      select: { id: true, title: true, kind: true, due: true, dog: { select: { name: true } } } }),
    prisma.careItem.findMany({ where: { recipient: user.id, kind: 'caregiverAccess', due: { gt: new Date() } },
      select: { title: true, id: true, dog: { select: { name: true, ownerId: true } }, ownerId: true } })
  ]);
  return <main className="mx-auto max-w-xl space-y-5 px-4 py-8">
    <h1 className="text-3xl font-bold">Buddies Plus</h1>
    <p>Keep private PDFs, add health reminders to your calendar, share temporary care notes and export a personalised pet passport.</p>
    {!access && <p role="alert">Plan unavailable. Your saved records are still here.</p>}
    {access?.configured && access.plan !== 'plus' && <Store />}
    {error && <p role="alert">Could not save. Check the date, PDF size, verified caregiver account and plan.</p>}
    {shared.filter(item => item.ownerId === item.dog.ownerId).map(item => <article key={item.id} className={panel}><strong>Care instructions for {item.dog.name}</strong>{item.title}</article>)}
    {items.length > 0 && <h2 className="text-xl font-bold">Saved items</h2>}
    {items.map(item => <article key={item.id} className={panel}>
      <strong>{item.dog.name} · {item.title}</strong>{item.due?.toISOString().slice(0,10)}
      {item.kind !== 'caregiverAccess' && <a className="underline" href={'/api/plus?id=' + item.id}>{item.kind === 'healthReminders' ? 'Download calendar reminder' : 'Download PDF'}</a>}
      <form action={remove}><button name="id" value={item.id} className="text-red-800 underline">{item.kind === 'caregiverAccess' ? 'Revoke access' : 'Delete item'}</button></form>
    </article>)}
    {access?.plan === 'plus' && dogs.map(dog => <section className="space-y-3" key={dog.id}>
      <h2 className="text-xl font-bold">{dog.name}</h2>
      <form action="/api/plus" className={panel}>
        <input type="hidden" name="dog" value={dog.id}/>
        <label>Pet passport style <select className={field} name="style"><option>Ocean</option><option>Forest</option></select></label>
        <button className={field}>Export ID and health summary</button>
        <small>Includes private medical notes. For personal use only.</small>
      </form>
      {Object.entries(tools).map(([kind,label]) => <form className={panel} key={kind} action={save}>
        <strong>{label}</strong>
        <input type="hidden" name="dogId" value={dog.id}/><input type="hidden" name="kind" value={kind}/>
        <input name="title" aria-label={label} className={field} required maxLength={150} placeholder={kind === 'caregiverAccess' ? 'Instructions to share' : 'Title'}/>
        {kind === 'caregiverAccess' && <label>Share only this note and dog name with a verified Buddies member<input required className={field} type="email" name="email" placeholder="Caregiver email"/></label>}
        {kind === 'documentStorage' ? <label>PDF up to 750 KB<input type="file" className="w-full" accept="application/pdf" required name="file"/></label> :
          <label>{kind === 'healthReminders' ? 'Due date' : 'Share until (UTC)'} <input className={field} required type="date" name="due"/></label>}
        <button className="rounded-lg bg-teal-800 p-3 text-white">{kind === 'caregiverAccess' ? 'Share note' : 'Save'}</button>
      </form>)}
    </section>)}
    <Link className="block underline" href="/dashboard/records">Basic vet records</Link>
    <Link href="/terms">Terms</Link> · <Link href="/privacy-policy">Privacy</Link>
  </main>;
}
