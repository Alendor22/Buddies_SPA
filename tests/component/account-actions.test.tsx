// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn() }));
vi.mock('@clerk/nextjs', () => ({ useAuth: mocks.auth, useUser: mocks.user }));
import AccountActions from '@/components/AccountActions';

afterEach(cleanup);

describe('account navigation', () => {
  it('opens the Buddies account settings for a signed-in user', () => {
    mocks.auth.mockReturnValue({ isSignedIn: true });
    mocks.user.mockReturnValue({ user: { imageUrl: 'https://example.test/avatar.png' } });
    render(<AccountActions notificationCount={3} />);
    expect(screen.getByRole('link', { name: 'Account settings' }).getAttribute('href')).toBe('/dashboard/account');
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('keeps sign-in and registration available to signed-out users', () => {
    mocks.auth.mockReturnValue({ isSignedIn: false });
    mocks.user.mockReturnValue({ user: null });
    render(<AccountActions />);
    fireEvent.click(screen.getByRole('button', { name: 'Account actions' }));
    expect(screen.getByRole('menuitem', { name: 'Sign in' }).getAttribute('href')).toBe('/sign-in');
    expect(screen.getByRole('menuitem', { name: 'Create account' }).getAttribute('href')).toBe('/sign-up');
  });
});
