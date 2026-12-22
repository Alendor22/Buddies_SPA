// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  start: vi.fn(), prepare: vi.fn(), attempt: vi.fn(), token: vi.fn(),
  confirm: vi.fn(), remove: vi.fn(), create: vi.fn(), replace: vi.fn(), refresh: vi.fn(), signOut: vi.fn(), profile: vi.fn(), connect: vi.fn()
}));
vi.mock('@clerk/nextjs', () => ({
  useSession: () => ({ session: {
    startVerification: mocks.start, prepareFirstFactorVerification: mocks.prepare,
    attemptFirstFactorVerification: mocks.attempt, getToken: mocks.token
  } }),
  useUser: () => ({ user: { createExternalAccount: mocks.connect } }),
  useClerk: () => ({ signOut: mocks.signOut, openUserProfile: mocks.profile }),
  useReverification: (fn: unknown) => fn
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }) }));
vi.mock('@/app/account/social-login/actions', () => ({ confirmSocialLogin: mocks.confirm, removeUnconfirmedSocialLogins: mocks.remove, createSocialProfile: mocks.create }));
import { beginAttempt } from '@/lib/authRecovery';
import SocialLoginSettings from '@/components/SocialLoginSettings';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.start.mockResolvedValue({ supportedFirstFactors: [{ strategy: 'email_code', emailAddressId: 'email-1' }] });
  mocks.prepare.mockResolvedValue({});
  mocks.attempt.mockResolvedValue({ status: 'complete' });
  mocks.token.mockResolvedValue('token');
  mocks.confirm.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe('social login confirmation', () => {
  it('offers the verified merge flow when a provider is already in use', async () => {
    mocks.connect.mockRejectedValueOnce(new Error('already claimed'));
    render(<SocialLoginSettings emailAddressId="email-1" email="owner@example.test"
      accounts={[{ id: 'f', provider: 'facebook' }]} pending={[]}
      legacyLink={false} conflict={false} canRemovePending />);
    expect(screen.getByRole('link', { name: 'Merge existing profiles' }).getAttribute('href')).toBe('/account/merge');
    fireEvent.click(screen.getByRole('button', { name: 'Connect Google' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Merge existing profiles');
    expect(mocks.connect).toHaveBeenCalledWith({ strategy: 'oauth_google', oidcPrompt: 'select_account', redirectUrl: '/account/social-login' });
  });

  it('shows providers from another verified identity without offering to reconnect them', () => {
    render(<SocialLoginSettings emailAddressId="email-1" email="owner@example.test"
      accounts={[{ id: 'g', provider: 'google' }]} pending={[]}
      otherAccounts={[{ id: 'f', provider: 'facebook' }]} otherIdentityCount={1}
      legacyLink={false} conflict={false} canRemovePending />);
    expect(screen.getByText('Facebook connected through another verified sign-in')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Facebook' })).toBeNull();
  });

  it('prevents new connections when linked identities cannot be checked', () => {
    render(<SocialLoginSettings emailAddressId="email-1" email="owner@example.test"
      accounts={[]} pending={[]} otherAccountsAvailable={false}
      legacyLink={false} conflict={false} canRemovePending />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Google' })).toBeNull();
  });

  it('offers an existing profile before creating a new one', async () => {
    mocks.create.mockResolvedValue({ ok: true });
    render(<SocialLoginSettings emailAddressId="email-1" email="owner@example.test"
      accounts={[{ id: 'g', provider: 'google' }]} pending={[{ id: 'g', provider: 'google' }]}
      legacyLink={false} conflict={false} canRemovePending={false} newProfile />);
    expect(screen.getByRole('button', { name: 'Sign in to existing profile' })).toBeTruthy();
    expect(mocks.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Create new profile' }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(['g']));
  });

  it('asks for an email code before confirming a second provider', async () => {
    render(<SocialLoginSettings emailAddressId="email-1" email="owner@example.test"
      accounts={[{ id: 'g', provider: 'google' }, { id: 'f', provider: 'facebook' }]}
      pending={[{ id: 'f', provider: 'facebook' }]} legacyLink={false} conflict={false} canRemovePending />);
    expect(screen.getByText(/use Facebook with your existing Buddies profile/)).toBeTruthy();
    expect(mocks.confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }));
    await screen.findByLabelText('Verification code');
    expect(mocks.prepare).toHaveBeenCalledWith({ strategy: 'email_code', emailAddressId: 'email-1' });
    fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify code' }));
    const button = await screen.findByRole('button', { name: 'Confirm profile connection' });
    expect(mocks.confirm).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith(['f']));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('does not approve a failed code', async () => {
    mocks.attempt.mockRejectedValueOnce(new Error('invalid code'));
    render(<SocialLoginSettings emailAddressId="email-1" email="owner@example.test"
      accounts={[{ id: 'f', provider: 'facebook' }]} pending={[{ id: 'f', provider: 'facebook' }]}
      legacyLink={false} conflict={false} canRemovePending />);
    fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }));
    await screen.findByLabelText('Verification code');
    fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify code' }));
    await screen.findByRole('alert');
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Confirm profile connection' })).toBeNull();
  });
});

it('offers a fresh provider attempt after Back without automatically approving a link', async () => {
  try {
    beginAttempt('google', true);
    render(<SocialLoginSettings emailAddressId="email-1" email="owner@example.test"
      accounts={[]} pending={[]} legacyLink={false} conflict={false} canRemovePending={false} />);
    expect(screen.getByRole('status').textContent).toContain('Connect Google again');
    expect(mocks.connect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Connect Google' }));
    await waitFor(() => expect(mocks.connect).toHaveBeenCalledWith({
      strategy: 'oauth_google', oidcPrompt: 'select_account', redirectUrl: '/account/social-login'
    }));
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
  } finally { sessionStorage.clear(); }
});
