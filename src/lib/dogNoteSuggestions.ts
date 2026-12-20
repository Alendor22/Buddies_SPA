export const DOG_NOTE_FIELDS = {
  temperament: {
    label: 'Temperament',
    maxLength: 500,
    common: ['Dog friendly', 'People friendly', 'Shy initially', 'Slow introductions', 'High energy', 'Calm demeanor', 'Noise sensitive', 'Leash reactive', 'Food motivated', 'Playful demeanor']
  },
  vaccinationNotes: {
    label: 'Vaccination notes',
    maxLength: 800,
    common: ['Records available', 'Records pending', 'Rabies recorded', 'DHPP recorded', 'Bordetella recorded', 'Boosters due', 'Visit scheduled', 'Status unknown']
  },
  medicalNotes: {
    label: 'Medical notes',
    maxLength: 800,
    common: ['No allergies', 'Allergies unknown', 'Sensitive stomach', 'Joint issues', 'Medication ongoing', 'Vet monitoring', 'Records available', 'Diet restrictions']
  }
} as const;

export type DogNoteField = keyof typeof DOG_NOTE_FIELDS;
export type DogNoteHistory = Record<DogNoteField, string[]>;
export type DogNoteValues = Record<DogNoteField, string | null>;

export function emptyDogNoteHistory(): DogNoteHistory {
  return { temperament: [], vaccinationNotes: [], medicalNotes: [] };
}

function noteKey(note: string) {
  return note.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
}

export function isShortDogNote(note: string) {
  const words = note.trim().split(/\s+/);
  return note.trim().length > 0 && note.trim().length <= 60 && words.length <= 2;
}

// Only short, repeated notes from the same owner's profiles are offered.
export function buildDogNoteHistory(rows: DogNoteValues[]): DogNoteHistory {
  const result = emptyDogNoteHistory();
  for (const field of Object.keys(DOG_NOTE_FIELDS) as DogNoteField[]) {
    const counts = new Map<string, { text: string; count: number; order: number }>();
    const common = new Set(DOG_NOTE_FIELDS[field].common.map(noteKey));
    rows.forEach((row, order) => {
      const seen = new Set<string>();
      for (const line of row[field]?.split(/\r?\n/) ?? []) {
        const note = line.trim().replace(/\s+/g, ' ');
        if (!isShortDogNote(note)) continue;
        const key = noteKey(note);
        if (common.has(key) || seen.has(key)) continue;
        seen.add(key);
        const previous = counts.get(key);
        if (previous) previous.count += 1;
        else counts.set(key, { text: note, count: 1, order });
      }
    });
    result[field] = [...counts.values()]
      .filter((entry) => entry.count >= 2)
      .sort((a, b) => b.count - a.count || a.order - b.order)
      .slice(0, 5)
      .map((entry) => entry.text);
  }
  return result;
}

export function appendDogNote(value: string, note: string, maxLength: number):
  { value: string; status: 'added' | 'duplicate' | 'limit' } {
  const cleaned = note.trim();
  const key = noteKey(cleaned);
  if (!key || value.split(/\r?\n/).some((line) => noteKey(line) === key)) {
    return { value, status: 'duplicate' };
  }
  const next = value.trimEnd() ? `${value.trimEnd()}\n${cleaned}` : cleaned;
  if (next.length > maxLength) return { value, status: 'limit' };
  return { value: next, status: 'added' };
}
