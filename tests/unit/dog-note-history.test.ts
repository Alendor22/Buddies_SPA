import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock('@/lib/db', () => ({ prisma: { dog: { findMany } } }));
import { getDogNoteHistory } from '@/lib/dogNoteHistory';

beforeEach(() => findMany.mockReset());

describe('private dog note history', () => {
  it('only reads the current owner’s note fields', async () => {
    findMany.mockResolvedValue([
      { temperament: 'Quiet observer', vaccinationNotes: null, medicalNotes: null },
      { temperament: 'Quiet observer', vaccinationNotes: null, medicalNotes: null }
    ]);
    expect((await getDogNoteHistory('owner-123')).temperament).toEqual(['Quiet observer']);
    expect(findMany).toHaveBeenCalledWith({
      where: { ownerId: 'owner-123' },
      select: { temperament: true, vaccinationNotes: true, medicalNotes: true },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 100
    });
  });
});
