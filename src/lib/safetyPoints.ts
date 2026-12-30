export function approximate(value: number | null) {
  return value === null ? null : Math.round(value * 100) / 100;
}

export type SafetyPoint = {
  lat: number;
  lng: number;
  slug: string;
  name: string;
  kind: 'Last seen' | 'Sighting';
};

type Position = { latitude: number | null; longitude: number | null };

export function safetyPoints(dog: Position & {
  name: string;
  slug: string;
  lostSince: Date | null;
  sightings: (Position & { createdAt: Date })[];
}) {
  const points: SafetyPoint[] = [];
  function add(position: Position, kind: SafetyPoint['kind']) {
    const lat = approximate(position.latitude);
    const lng = approximate(position.longitude);
    if (lat === null || lng === null || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return;
    points.push({ lat, lng, slug: dog.slug, name: dog.name, kind });
  }
  add(dog, 'Last seen');
  for (const sighting of dog.sightings) {
    if (dog.lostSince && sighting.createdAt >= dog.lostSince) add(sighting, 'Sighting');
  }
  return points;
}
