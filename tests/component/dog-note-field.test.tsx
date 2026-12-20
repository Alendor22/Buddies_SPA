// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import DogNoteField from '@/components/DogNoteField';

afterEach(cleanup);

describe('dog note field', () => {
  it('adds a field-specific suggestion to editable text and submits it', () => {
    const { container } = render(<form>
      <DogNoteField field="vaccinationNotes" defaultValue="Clinic visit" history={['Vet visit']} />
      <DogNoteField field="medicalNotes" />
    </form>);
    const vaccination = screen.getByRole('combobox', { name: 'Add a suggested note to Vaccination notes' });
    expect(within(vaccination).getByRole('option', { name: 'Vet visit' })).toBeTruthy();
    expect(within(vaccination).queryByRole('option', { name: 'Sensitive stomach' })).toBeNull();
    fireEvent.change(vaccination, { target: { value: 'Rabies recorded' } });
    const textarea = screen.getByLabelText('Vaccination notes') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Clinic visit\nRabies recorded');
    expect(new FormData(container.querySelector('form')!).get('vaccinationNotes')).toBe(textarea.value);
    fireEvent.change(textarea, { target: { value: 'Edited note' } });
    expect(new FormData(container.querySelector('form')!).get('vaccinationNotes')).toBe('Edited note');
    expect((screen.getByLabelText('Medical notes') as HTMLTextAreaElement).value).toBe('');
  });

  it('keeps existing text when a suggestion is duplicated or too long', () => {
    render(<DogNoteField field="temperament" defaultValue="High energy" />);
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'High energy' } });
    expect(screen.getByRole('status').textContent).toContain('already included');
    fireEvent.change(screen.getByLabelText('Temperament'), { target: { value: 'x'.repeat(500) } });
    fireEvent.change(select, { target: { value: 'Dog friendly' } });
    expect(screen.getByRole('status').textContent).toContain('character limit');
    expect((screen.getByLabelText('Temperament') as HTMLTextAreaElement).value).toHaveLength(500);
  });
});
