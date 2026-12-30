import { expect, it } from 'vitest';
import { safetyPoints } from '../../src/lib/safetyPoints';

const dog = {
  name: 'Max', slug: 'max', lostSince: new Date(100),
  latitude: 51.12345, longitude: -1.237,
  sightings: [
    { latitude: 12, longitude: 13, createdAt: new Date(99) },
    { latitude: 0, longitude: -0.1279, createdAt: new Date(101), note: 'private' }
  ]
};

it('returns rounded public points only for the current incident', () => {
  expect(safetyPoints(dog)).toEqual([
    { name: 'Max', slug: 'max', lat: 51.12, lng: -1.24, kind: 'Last seen' },
    { name: 'Max', slug: 'max', lat: 0, lng: -0.13, kind: 'Sighting' }
  ]);
});

it('keeps sightings when the original location is missing', () => {
  expect(safetyPoints({ ...dog, latitude: null })).toHaveLength(1);
});

it('omits invalid points and sightings without an incident date', () => {
  expect(safetyPoints({ ...dog, longitude: 200, lostSince: null })).toEqual([]);
});
