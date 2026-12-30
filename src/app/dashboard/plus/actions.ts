'use server';

import { redirect } from 'next/navigation';
import { requireCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { canUse } from '@/lib/billing/service';

const home = '/dashboard/plus';
export async function remove(data: FormData) {
  const user = await requireCurrentUser();
  await prisma.careItem.deleteMany({ where: { ownerId: user.id, id: String(data.get('id')) } });
  redirect(home);
}

export async function save(data: FormData) {
  const user = await requireCurrentUser();
  const dogId = String(data.get('dogId'));
  const dog = await prisma.dog.findFirst({ where: { id: dogId, ownerId: user.id } });
  if (!dog) redirect(home + '?error=dog');
  const kind = data.get('kind');
  if (kind !== 'healthReminders' && kind !== 'caregiverAccess' && kind !== 'documentStorage') redirect(home);
  if (!await canUse(user.id, kind)) redirect(home + '?error=plan');
  const title = String(data.get('title') ?? '').trim();
  if (!title || title.length > 150) redirect(home + '?error=title');
  let due: Date | null = null;
  let recipient: string | null = null;
  let content: Uint8Array<ArrayBuffer> | null = null;
  if (kind === 'documentStorage') {
    const file = data.get('file');
    if (!(file instanceof File) || file.size > 750000 || await file.slice(0,5).text() !== '%PDF-') redirect(home + '?error=file');
    content = new Uint8Array(await file.arrayBuffer());
  } else {
    due = new Date(String(data.get('due')) + 'T23:59:59Z');
    if (!Number.isFinite(due.getTime()) || due.getTime() <= Date.now()) redirect(home + '?error=date');
    if (kind === 'caregiverAccess') {
      const person = await prisma.user.findFirst({ where: {
        email: String(data.get('email')).trim().toLowerCase(), emailVerifiedAt: { not: null }
      }, select: { id: true } });
      if (!person || person.id === user.id) redirect(home + '?error=recipient');
      recipient = person.id;
    }
  }
  await prisma.careItem.create({ data: { dogId, ownerId: user.id, kind, title, due, recipient, content } });
  redirect(home);
}
