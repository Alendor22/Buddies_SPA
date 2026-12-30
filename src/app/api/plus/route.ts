import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { canUse } from '@/lib/billing/service';

function download(body: BodyInit, type: string, name: string) {
  return new Response(body, { headers: {
    'Cache-Control': 'private, no-store', 'Content-Type': type,
    'Content-Disposition': 'attachment; filename="' + name + '"',
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox"
  } });
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  const query = new URL(request.url).searchParams;
  const dogId = query.get('dog');
  const missing = () => new Response(null, { status: 404 });
  if (dogId) {
    const dog = await prisma.dog.findFirst({ where: { ownerId: user.id, id: dogId } });
    if (!dog) return missing();
    if (!await canUse(user.id, 'passportExport')) return new Response(null, { status: 403 });
    const color = query.get('style') === 'Forest' ? '#14532d' : '#075985';
    const escape = (v: string | null) => (v || '—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    return download(`<!doctype html><meta charset="utf-8"><title>Buddies ID</title>
      <main style="font:18px system-ui;max-width:34em;margin:auto;border-top:12px solid ${color}">
      <p>BUDDIES / PERSONAL PET PASSPORT</p><h1 style="color:${color}">${escape(dog.name)}</h1>
      <p>${escape(dog.breed)} · ${escape(dog.publicId)}</p><h2>Vaccinations</h2><p>${escape(dog.vaccinationNotes)}</p>
      <h2>Medical notes</h2><p>${escape(dog.medicalNotes)}</p><small>Owner supplied. Not a travel document.</small></main>`,
      'text/html; charset=utf-8','Buddies.html');
  }
  const item = await prisma.careItem.findFirst({ where: { ownerId: user.id, id: query.get('id') ?? '' } });
  if (!item) return missing();
  if (item.content) return download(new Uint8Array(item.content), 'application/pdf', 'Record.pdf');
  if (!item.due || item.kind !== 'healthReminders') return missing();
  const stamp = new Date().toISOString().replace(/[-:]/g,'').slice(0,15) + 'Z';
  const date = item.due.toISOString().slice(0,10).replaceAll('-','');
  const title = item.title.replace(/[\r\n,;\\]/g,' ');
  return download(['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Buddies//Care//EN','BEGIN:VEVENT',
    'UID:' + item.id + '@buddies','DTSTAMP:' + stamp,'DTSTART;VALUE=DATE:' + date,'SUMMARY:' + title,
    'BEGIN:VALARM','TRIGGER:-P1D','ACTION:DISPLAY','DESCRIPTION:Pet care reminder','END:VALARM',
    'END:VEVENT','END:VCALENDAR',''].join('\r\n'), 'text/calendar','Reminder.ics');
}
