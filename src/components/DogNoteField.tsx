'use client';

import { useId, useState } from 'react';
import { appendDogNote, DOG_NOTE_FIELDS, isShortDogNote, type DogNoteField as NoteField } from '@/lib/dogNoteSuggestions';

export default function DogNoteField({ field, defaultValue = '', history = [] }: {
  field: NoteField;
  defaultValue?: string | null;
  history?: string[];
}) {
  const id = useId();
  const [value, setValue] = useState(defaultValue ?? '');
  const [message, setMessage] = useState('');
  const { label, maxLength, common } = DOG_NOTE_FIELDS[field];
  const saved = history.filter(isShortDogNote);

  function addNote(note: string) {
    if (!note || !isShortDogNote(note)) return;
    const result = appendDogNote(value, note, maxLength);
    setValue(result.value);
    setMessage(result.status === 'added' ? 'Note added. You can edit it below.'
      : result.status === 'duplicate' ? 'This note is already included.'
      : 'The note exceeds the character limit. Shorten the text and try again.');
  }

  return (
    <div className="grid gap-2 text-sm">
      <label htmlFor={id} className="font-medium">{label}</label>
      <select
        aria-label={`Add a suggested note to ${label}`}
        value=""
        onChange={(event) => addNote(event.target.value)}
        className="rounded-lg border px-3 py-3 text-base"
      >
        <option value="">Add a suggested note</option>
        {saved.length > 0 && <optgroup label="Your saved notes">
          {saved.map((note) => <option key={note} value={note}>{note}</option>)}
        </optgroup>}
        <optgroup label="Common notes">
          {common.map((note) => <option key={note} value={note}>{note}</option>)}
        </optgroup>
      </select>
      <textarea
        id={id}
        name={field}
        value={value}
        onChange={(event) => { setValue(event.target.value); setMessage(''); }}
        rows={3}
        maxLength={maxLength}
        className="rounded-lg border px-3 py-3 text-base"
      />
      <p className="text-slate-600">Select only notes that apply to this dog.</p>
      <p role="status" className="text-slate-600">{message}</p>
    </div>
  );
}
