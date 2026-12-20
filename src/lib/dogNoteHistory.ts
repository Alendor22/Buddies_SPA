import { prisma } from '@/lib/db';
import { buildDogNoteHistory } from '@/lib/dogNoteSuggestions';

export async function getDogNoteHistory(ownerId: string) {
  const dogs = await prisma.dog.findMany({
    where: { ownerId },
    select: { temperament: true, vaccinationNotes: true, medicalNotes: true },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: 100
  });
  return buildDogNoteHistory(dogs);
}
