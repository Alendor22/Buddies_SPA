import { prisma } from '@/lib/db';
import { invalidate } from '@/lib/platform/redis/cache';
import { getRedis } from '@/lib/platform/redis/client';
import { redisKeys, redisTtl } from '@/lib/platform/redis/keys';

const redis = getRedis();

export type ActiveCheckIn = {
  dogId: string;
  ownerId: string;
  placeName: string;
  latitude: number;
  longitude: number;
  note: string | null;
  checkedInAt: string;
  expiresAt: string;
};

function fromDatabase(record: {
  dogId: string;
  userId: string;
  placeName: string;
  latitude: number;
  longitude: number;
  note: string | null;
  createdAt: Date;
  expiresAt: Date;
}): ActiveCheckIn {
  return {
    dogId: record.dogId,
    ownerId: record.userId,
    placeName: record.placeName,
    latitude: record.latitude,
    longitude: record.longitude,
    note: record.note,
    checkedInAt: record.createdAt.toISOString(),
    expiresAt: record.expiresAt.toISOString()
  };
}

async function loadActiveCheckInsFromDatabase() {
  const records = await prisma.checkIn.findMany({
    where: { expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    take: 250,
    select: {
      dogId: true,
      userId: true,
      placeName: true,
      latitude: true,
      longitude: true,
      note: true,
      createdAt: true,
      expiresAt: true
    }
  });
  return records.map(fromDatabase);
}

/** True when Redis is configured to accelerate check-in reads. PostgreSQL remains authoritative. */
export function checkInsAvailable() {
  return Boolean(redis);
}

/** Cache a check-in only after the caller has committed it to PostgreSQL. */
export async function saveCheckIn(record: ActiveCheckIn, ttlSeconds: number) {
  if (!redis) return;
  const ttl = Math.max(1, Math.ceil(ttlSeconds));
  await Promise.all([
    redis.set(redisKeys.checkIns.dog(record.dogId), record, { ex: ttl }),
    invalidate(redis, redisKeys.checkIns.active)
  ]);
}

/** Delete the durable row first, then best-effort Redis entries. */
export async function removeCheckIn(dogId: string, ownerId: string) {
  const deleted = await prisma.checkIn.deleteMany({
    where: { dogId, userId: ownerId, expiresAt: { gt: new Date() } }
  });

  if (redis) {
    await Promise.all([
      redis.del(redisKeys.checkIns.dog(dogId)).catch(() => undefined),
      invalidate(redis, redisKeys.checkIns.active)
    ]);
  }
  return deleted.count;
}

export async function getCheckIn(dogId: string) {
  if (redis) {
    try {
      const cached = await redis.get<ActiveCheckIn>(redisKeys.checkIns.dog(dogId));
      if (cached && new Date(cached.expiresAt).getTime() > Date.now()) return cached;
    } catch {
      // Redis is an accelerator; fall through to the durable row.
    }
  }

  const record = await prisma.checkIn.findFirst({
    where: { dogId, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' }
  });
  if (!record) return null;

  const active = fromDatabase(record);
  if (redis) {
    const ttl = Math.max(1, Math.ceil((record.expiresAt.getTime() - Date.now()) / 1000));
    await redis.set(redisKeys.checkIns.dog(dogId), active, { ex: ttl }).catch(() => undefined);
  }
  return active;
}

export async function listActiveCheckIns() {
  if (redis) {
    try {
      const cached = await redis.get<ActiveCheckIn[]>(redisKeys.checkIns.active);
      if (Array.isArray(cached)) {
        return cached.filter((record) => new Date(record.expiresAt).getTime() > Date.now());
      }
    } catch {
      // Redis is an accelerator; load the authoritative list from PostgreSQL.
    }
  }

  const active = await loadActiveCheckInsFromDatabase();
  if (redis) {
    await redis.set(redisKeys.checkIns.active, active, { ex: redisTtl.checkInSnapshotSeconds }).catch(() => undefined);
  }
  return active;
}

export function distanceMiles(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const radius = 3958.8;
  const toRadians = (value: number) => value * Math.PI / 180;
  const latitudeDelta = toRadians(b.latitude - a.latitude);
  const longitudeDelta = toRadians(b.longitude - a.longitude);
  const latitudeA = toRadians(a.latitude);
  const latitudeB = toRadians(b.latitude);
  const h = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(latitudeA) * Math.cos(latitudeB) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(h));
}
