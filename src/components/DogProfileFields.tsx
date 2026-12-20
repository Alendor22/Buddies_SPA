'use client';

import { useId, useState, useSyncExternalStore } from 'react';
import { ageParts, DOG_BREEDS, MAX_AGE_YEARS, MAX_BREEDS } from '@/lib/dogProfileSelections';

const coarsePointer = '(pointer: coarse)';
function subscribeToPointer(listener: () => void) {
  const media = window.matchMedia(coarsePointer);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}
function getCoarsePointer() { return window.matchMedia(coarsePointer).matches; }
function getServerPointer() { return false; }

type WheelOption = { value: string; label: string };
function ScrollWheel({ label, value, options, onChange }: {
  label: string; value: string; options: WheelOption[]; onChange: (value: string) => void;
}) {
  const id = useId();
  const coarse = useSyncExternalStore(subscribeToPointer, getCoarsePointer, getServerPointer);
  return <div className="grid gap-1">
    <label htmlFor={id} className="text-sm font-medium">{label}</label>
    <select id={id} size={coarse ? undefined : 5} value={value} onChange={event => onChange(event.target.value)}
      className="w-full rounded-lg border bg-white px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-sky-600">
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </div>;
}

export function RadioChoices({ label, name, options, defaultValue }: {
  label: string; name: string; options: WheelOption[]; defaultValue: string;
}) {
  return <fieldset className="grid gap-2">
    <legend className="text-sm font-medium">{label}</legend>
    <div className="flex flex-wrap gap-2">
      {options.map(option => <label key={option.value} className="flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2">
        <input type="radio" name={name} value={option.value} defaultChecked={option.value === defaultValue} />
        {option.label}
      </label>)}
    </div>
  </fieldset>;
}

const custom = '__custom__';
const catalog = new Map<string, string>(DOG_BREEDS.map(breed => [breed.toLowerCase(), breed]));
const breedOptions = [
  { value: '', label: 'Unknown / not selected' },
  ...DOG_BREEDS.map(breed => ({ value: breed, label: breed })),
  { value: custom, label: 'Other breed' }
];
const yearOptions = [{ value: '', label: 'Years' }, ...Array.from({ length: MAX_AGE_YEARS + 1 }, (_, n) => ({ value: String(n), label: String(n) }))];
const monthOptions = [{ value: '', label: 'Months' }, ...Array.from({ length: 12 }, (_, n) => ({ value: String(n), label: String(n) }))];

type BreedChoice = { selection: string; customValue: string };
function breedChoice(value: string): BreedChoice {
  const matched = catalog.get(value.trim().toLowerCase());
  return matched ? { selection: matched, customValue: '' }
    : value ? { selection: custom, customValue: value } : { selection: '', customValue: '' };
}

export default function DogProfileFields({ breeds = [], legacyBreed, birthDate, estimated = false, gender, today }: {
  breeds?: string[]; legacyBreed?: string | null; birthDate?: string | null;
  estimated?: boolean; gender?: string | null; today: string;
}) {
  const [choices, setChoices] = useState<BreedChoice[]>(() => {
    const initial = breeds.length ? breeds : legacyBreed ? [legacyBreed] : [''];
    return initial.map(breedChoice);
  });
  const initialAge = birthDate ? ageParts(new Date(birthDate + 'T12:00:00Z'), new Date(today + 'T12:00:00Z')) : null;
  const [mode, setMode] = useState<'estimated' | 'exact' | 'unknown'>(initialAge && initialAge.years > MAX_AGE_YEARS ? 'exact' : 'estimated');
  const [ageChanged, setAgeChanged] = useState(false);
  const [years, setYears] = useState(initialAge ? String(initialAge.years) : '');
  const [months, setMonths] = useState(initialAge ? String(initialAge.months) : '');
  const [exactDate, setExactDate] = useState(birthDate ?? '');
  const sex = gender?.toLowerCase() === 'male' ? 'Male' : gender?.toLowerCase() === 'female' ? 'Female' : gender || '';
  const sexOptions = [{ value: 'Male', label: 'Male' }, { value: 'Female', label: 'Female' }, { value: '', label: 'Not specified' }];
  if (sex && sex !== 'Male' && sex !== 'Female') sexOptions.push({ value: sex, label: 'Previously recorded: ' + sex });

  function changeBreed(index: number, change: Partial<BreedChoice>) {
    setChoices(current => current.map((choice, i) => i === index ? { ...choice, ...change } : choice));
  }

  return <div className="grid gap-5 md:col-span-2">
    <fieldset className="grid gap-3 rounded-xl border p-4">
      <legend className="px-1 text-sm font-semibold">Breed</legend>
      <input type="hidden" name="breedSelection" value="1" />
      {choices.map((choice, index) => <div key={index} className="grid gap-2">
        <ScrollWheel label={'Breed ' + (index + 1)} value={choice.selection} options={breedOptions}
          onChange={selection => changeBreed(index, { selection })} />
        {choice.selection === custom && <label className="grid gap-1 text-sm">
          Enter breed {index + 1}
          <input value={choice.customValue} maxLength={120} required onChange={event => changeBreed(index, { customValue: event.target.value })}
            className="rounded-lg border px-3 py-3 text-base" />
        </label>}
        <input type="hidden" name="breeds" value={choice.selection === custom ? choice.customValue : choice.selection} />
        {index > 0 && <button type="button" className="justify-self-start rounded-lg border px-3 py-2 text-sm"
          onClick={() => setChoices(current => current.filter((_, i) => i !== index))}>Remove breed {index + 1}</button>}
      </div>)}
      {choices.length < MAX_BREEDS && <button type="button" className="justify-self-start rounded-lg border px-3 py-2 text-sm"
        onClick={() => setChoices(current => [...current, breedChoice('')])}>Add another breed</button>}
    </fieldset>
    <fieldset className="grid gap-3 rounded-xl border p-4">
      <legend className="px-1 text-sm font-semibold">Age</legend>
      <input type="hidden" name="ageMode" value={mode === 'estimated' && birthDate && !ageChanged ? 'preserve' : mode} />
      {mode === 'estimated' && birthDate && !ageChanged && <>
        <input type="hidden" name="birthDate" value={birthDate} />
        <input type="hidden" name="birthDateEstimated" value={String(estimated)} />
      </>}
      <div className="flex flex-wrap gap-2">
        {([['estimated', 'Estimated age'], ['exact', 'Known birth date'], ['unknown', 'Not provided']] as const).map(([value, label]) =>
          <label key={value} className="flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2">
            <input type="radio" name="ageChoice" value={value} checked={mode === value} onChange={() => setMode(value)} />{label}
          </label>)}
      </div>
      {mode === 'estimated' && <div className="grid grid-cols-2 gap-3">
        <div><ScrollWheel label="Years" value={years} options={yearOptions} onChange={value => { setYears(value); setAgeChanged(true); }} /><input type="hidden" name="ageYears" value={years} /></div>
        <div><ScrollWheel label="Months" value={months} options={monthOptions} onChange={value => { setMonths(value); setAgeChanged(true); }} /><input type="hidden" name="ageMonths" value={months} /></div>
        <p className="col-span-2 text-sm text-slate-600">Choose 0 years for a puppy. Leave both wheels blank if age is unknown.</p>
      </div>}
      {mode === 'exact' && <label className="grid gap-1 text-sm font-medium">Birth date
        <input type="date" name="birthDate" value={exactDate} max={today} required onChange={event => setExactDate(event.target.value)}
          className="rounded-lg border px-3 py-3 text-base" />
      </label>}
    </fieldset>
    <RadioChoices label="Sex" name="gender" options={sexOptions} defaultValue={sex} />
  </div>;
}
