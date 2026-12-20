import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/db';
import { publicEventVisibility } from '@/lib/social/publicEvent';
import { assertEnabled, MetaError, origin } from './security';

export type ShareKind = 'profile' | 'walk' | 'event';

export function shareLinks(id: string, title: string) {
  const url = `${origin()}/share/meta/${id}`;
  return { url, facebook: `https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: url })}`, whatsapp: `https://wa.me/?${new URLSearchParams({ text: `${title} ${url}` })}` };
}

export async function createShare(ownerId: string, kind: ShareKind, resourceId: string, previewConsent = false) {
  assertEnabled('SHARING');
  let title: string;
  if (kind === 'profile') {
    const dog = await prisma.dog.findFirst({ where: { id: resourceId, ownerId }, select: { name: true } });
    if (!dog) throw new MetaError(404, 'Profile not found.');
    title = `Meet ${dog.name} on Buddies`;
  } else if (kind === 'walk') {
    const walk = await prisma.walk.findFirst({ where: { id: resourceId, dog: { ownerId } }, select: { dog: { select: { name: true } } } });
    if (!walk) throw new MetaError(404, 'Walk not found.');
    title = `A walk with ${walk.dog.name} on Buddies`;
  } else {
    const event = await prisma.socialEvent.findFirst({ where: { id: resourceId, hostId: ownerId, ...publicEventVisibility }, select: { title: true } });
    if (!event) throw new MetaError(404, 'Public event not found.');
    title = `${event.title} on Buddies`;
  }
  // Older clients consented only to a title. Keep their shares title-only.
  const share = await prisma.metaShare.create({ data: {
    id: randomUUID(), ownerId, title: title.slice(0, 160), expiresAt: new Date(Date.now() + 7 * 86400000),
    ...(previewConsent ? { resourceKind: kind, resourceId } : {})
  } });
  return { ...share, ...shareLinks(share.id, share.title) };
}

export function publicPhotoUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch { return null; }
}

export async function getSharePreview(id: string) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) return null;
  const share = await prisma.metaShare.findFirst({
    where: { id, expiresAt: { gt: new Date() } },
    select: { ownerId: true, title: true, resourceKind: true, resourceId: true }
  });
  if (!share) return null;
  const base = { title: share.title, photoUrl: null, startsAt: null, locationName: null, eventId: null, upcoming: false };
  if (!share.resourceKind && !share.resourceId) return { ...base, kind: 'summary' as const };
  if (!share.resourceId) return null;
  if (share.resourceKind === 'profile') {
    const dog = await prisma.dog.findFirst({ where: { id: share.resourceId, ownerId: share.ownerId }, select: { name: true, photoUrl: true } });
    return dog ? { ...base, title: `Meet ${dog.name} on Buddies`, photoUrl: publicPhotoUrl(dog.photoUrl), kind: 'profile' as const } : null;
  }
  if (share.resourceKind === 'walk') {
    const walk = await prisma.walk.findFirst({ where: { id: share.resourceId, dog: { ownerId: share.ownerId } }, select: { dog: { select: { name: true } } } });
    return walk ? { ...base, title: `A walk with ${walk.dog.name} on Buddies`, kind: 'walk' as const } : null;
  }
  if (share.resourceKind === 'event') {
    const event = await prisma.socialEvent.findFirst({
      where: { id: share.resourceId, hostId: share.ownerId, ...publicEventVisibility },
      select: { id: true, title: true, startsAt: true, locationName: true }
    });
    return event ? { ...base, title: event.title, startsAt: event.startsAt, locationName: event.locationName, eventId: event.id, upcoming: event.startsAt.getTime() > Date.now(), kind: 'event' as const } : null;
  }
  return null;
}
