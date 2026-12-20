// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DogProfileFields from '@/components/DogProfileFields';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn()
  }));
});
afterEach(cleanup);

describe('dog profile fields', () => {
  it('adds and removes breeds and submits age and sex selections', () => {
    const { container } = render(<form><DogProfileFields today="2026-03-31" /></form>);
    fireEvent.change(screen.getByLabelText('Breed 1'), { target: { value: 'Pug' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add another breed' }));
    fireEvent.change(screen.getByLabelText('Breed 2'), { target: { value: '__custom__' } });
    fireEvent.change(screen.getByLabelText('Enter breed 2'), { target: { value: 'Village dog' } });
    fireEvent.change(screen.getByLabelText('Years'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Months'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Female' }));
    const data = new FormData(container.querySelector('form')!);
    expect(data.getAll('breeds')).toEqual(['Pug', 'Village dog']);
    expect(data.get('ageMode')).toBe('estimated');
    expect(data.get('ageYears')).toBe('3');
    expect(data.get('ageMonths')).toBe('4');
    expect(data.get('gender')).toBe('Female');
    fireEvent.click(screen.getByRole('button', { name: 'Remove breed 2' }));
    expect(new FormData(container.querySelector('form')!).getAll('breeds')).toEqual(['Pug']);
  });
  it('preserves an existing exact birthday until the age changes', () => {
    const { container } = render(<form><DogProfileFields breeds={['Unlisted breed']} birthDate="2020-02-29" today="2026-03-31" gender="Male" /></form>);
    const data = new FormData(container.querySelector('form')!);
    expect(data.get('ageMode')).toBe('preserve');
    expect(data.get('birthDate')).toBe('2020-02-29');
    expect(screen.getByLabelText('Enter breed 1')).toHaveProperty('value', 'Unlisted breed');
    fireEvent.change(screen.getByLabelText('Years'), { target: { value: '7' } });
    expect(new FormData(container.querySelector('form')!).get('ageMode')).toBe('estimated');
  });
});
