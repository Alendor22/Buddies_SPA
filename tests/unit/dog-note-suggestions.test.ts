import { describe, expect, it } from 'vitest';
import { appendDogNote, buildDogNoteHistory, DOG_NOTE_FIELDS, isShortDogNote } from '@/lib/dogNoteSuggestions';

describe('dog note suggestions', () => {
  it('keeps every common suggestion to two words or fewer', () => {
    for (const field of Object.values(DOG_NOTE_FIELDS)) {
      expect(field.common.length).toBeGreaterThan(0);
      expect(field.common.every(isShortDogNote)).toBe(true);
    }
    expect(isShortDogNote('Sensitive   stomach')).toBe(true);
    expect(isShortDogNote('Sensitive to noise')).toBe(false);
    expect(isShortDogNote(' ')).toBe(false);
  });

  it('ranks repeated short notes per field and excludes common and long notes', () => {
    const row = (temperament: string | null, vaccinationNotes: string | null, medicalNotes: string | null) =>
      ({ temperament, vaccinationNotes, medicalNotes });
    const history = buildDogNoteHistory([
      row('Quiet observer', 'Clinic visit', 'Skin sensitivity'),
      row('quiet observer', 'Clinic visit', 'Sensitive stomach'),
      row('Curious explorer', 'Clinic visit', 'skin sensitivity'),
      row('Quiet observer', 'Follow up needed', 'Unique note'),
      row('Curious explorer', null, null),
      row('Dog friendly', null, null),
      row('Dog friendly', null, null)
    ]);
    expect(history.temperament).toEqual(['Quiet observer', 'Curious explorer']);
    expect(history.vaccinationNotes).toEqual(['Clinic visit']);
    expect(history.medicalNotes).toEqual(['Skin sensitivity']);
  });

  it('counts each short line once per dog when notes contain multiple lines', () => {
    const row = (temperament: string) => ({ temperament, vaccinationNotes: null, medicalNotes: null });
    const history = buildDogNoteHistory([
      row('Quiet observer\nQuiet observer\nCurious explorer'),
      row('quiet observer\nOther comment'),
      row('Single note\nSingle note')
    ]);
    expect(history.temperament).toEqual(['Quiet observer']);
  });

  it('appends without replacing text and rejects duplicates or overflow', () => {
    expect(appendDogNote('Custom note', 'High energy', 100)).toEqual({ value: 'Custom note\nHigh energy', status: 'added' });
    expect(appendDogNote('Custom note\nHIGH ENERGY', 'High energy', 100).status).toBe('duplicate');
    expect(appendDogNote('12345', 'High energy', 10)).toEqual({ value: '12345', status: 'limit' });
  });
});
