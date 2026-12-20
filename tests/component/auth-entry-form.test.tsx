// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), signOut: vi.fn() }));
vi.mock('@clerk/nextjs', () => ({
  useAuth: mocks.auth, useClerk: () => ({ signOut: mocks.signOut }),
  SignIn: () => <div>Clerk sign in form</div>, SignUp: () => <div>Clerk sign up form</div>
}));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
import AuthEntryForm from '@/components/AuthEntryForm';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockReturnValue({ isLoaded: true, isSignedIn: false });
  mocks.signOut.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('auth entry form', () => {
  it('shows the Clerk form when signed out', () => {
    render(<AuthEntryForm mode="sign-in" returnPath="/dashboard" />);
    expect(screen.getByText('Clerk sign in form')).toBeInTheDocument();
  });

  it('shows the Clerk sign-up form when signed out', () => {
    render(<AuthEntryForm mode="sign-up" returnPath="/dashboard" />);
    expect(screen.getByText('Clerk sign up form')).toBeInTheDocument();
  });

  it('offers an explicit way forward and account switching when already signed in', async () => {
    mocks.auth.mockReturnValue({ isLoaded: true, isSignedIn: true });
    render(<AuthEntryForm mode="sign-in" returnPath="/account/merge" />);
    expect(screen.getByRole('link', { name: 'Continue to Buddies' })).toHaveAttribute('href', '/account/merge');
    fireEvent.click(screen.getByRole('button', { name: 'Use a different account' }));
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith({
      redirectUrl: '/sign-in?redirect_url=%2Faccount%2Fmerge'
    }));
  });

  it('reports a sign-out failure', async () => {
    mocks.auth.mockReturnValue({ isLoaded: true, isSignedIn: true });
    mocks.signOut.mockRejectedValue(new Error('failed'));
    render(<AuthEntryForm mode="sign-up" returnPath="/dashboard" />);
    fireEvent.click(screen.getByRole('button', { name: 'Use a different account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not sign out');
  });
});
