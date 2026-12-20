import { describe, expect, it } from 'vitest';
import { ageParts, MAX_BREEDS, parseDogSelections } from '@/lib/dogProfileSelections';

const today = new Date('2026-03-31T12:00:00Z');
function form(values: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : [value]) data.append(key, item);
  }
  return data;
}

describe('dog profile selections', () => {
  it('stores mixed breeds separately and retains a searchable display value', () => {
    const result = parseDogSelections(form({ breedSelection: '1', breeds: [' Pug ', 'Beagle', 'pug'], gender: 'Female' }), today);
    expect(result).toMatchObject({ ok: true, data: { breeds: ['Pug', 'Beagle'], breed: 'Pug / Beagle', gender: 'Female' } });
  });
  it('accepts legacy single breeds and clears explicitly empty selections', () => {
    expect(parseDogSelections(form({ breed: 'Mastiff mix' }), today)).toMatchObject({ ok: true, data: { breeds: ['Mastiff mix'] } });
    expect(parseDogSelections(form({ breedSelection: '1', breeds: [''] }), today)).toMatchObject({ ok: true, data: { breeds: [], breed: null } });
  });
  it('rejects oversized or excessive breed inputs', () => {
    expect(parseDogSelections(form({ breedSelection: '1', breeds: Array(MAX_BREEDS + 1).fill('Pug') }), today)).toEqual({ ok: false, field: 'breed' });
    expect(parseDogSelections(form({ breedSelection: '1', breeds: 'a'.repeat(121) }), today)).toEqual({ ok: false, field: 'breed' });
  });
  it('records estimated years and months using a valid calendar date', () => {
    const result = parseDogSelections(form({ ageMode: 'estimated', ageYears: '1', ageMonths: '1' }), today);
    expect(result).toMatchObject({ ok: true, data: { birthDate: new Date('2025-02-28T12:00:00Z'), birthDateEstimated: true } });
    expect(ageParts(new Date('2026-01-31T12:00:00Z'), new Date('2026-02-28T12:00:00Z'))).toEqual({ years: 0, months: 1 });
  });
  it('keeps a known or previously estimated date when the age is unchanged', () => {
    expect(parseDogSelections(form({ ageMode: 'preserve', birthDate: '2020-02-29', birthDateEstimated: 'false' }), today))
      .toMatchObject({ ok: true, data: { birthDate: new Date('2020-02-29T12:00:00Z'), birthDateEstimated: false } });
    expect(parseDogSelections(form({ ageMode: 'preserve', birthDate: '2020-02-29', birthDateEstimated: 'true' }), today))
      .toMatchObject({ ok: true, data: { birthDateEstimated: true } });
  });
  it('supports unknown age and rejects impossible dates and invalid wheel values', () => {
    expect(parseDogSelections(form({ ageMode: 'unknown', birthDate: '2020-01-01' }), today)).toMatchObject({ ok: true, data: { birthDate: null } });
    expect(parseDogSelections(form({ ageMode: 'estimated', ageYears: '', ageMonths: '' }), today)).toMatchObject({ ok: true, data: { birthDate: null } });
    for (const value of ['2026-02-30', '2026-04-01', 'garbage']) {
      expect(parseDogSelections(form({ ageMode: 'exact', birthDate: value }), today)).toEqual({ ok: false, field: 'birthDate' });
    }
    for (const value of ['12', '-1', '1.5']) {
      expect(parseDogSelections(form({ ageMode: 'estimated', ageYears: '2', ageMonths: value }), today)).toEqual({ ok: false, field: 'birthDate' });
    }
  });
});
