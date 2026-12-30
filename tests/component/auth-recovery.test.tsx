// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AuthAnalytics, { redactAuthUrl } from '@/components/AuthAnalytics';
import AuthEntryForm from '@/components/AuthEntryForm';
import { beginAttempt, completeAttempt, entryUrl, inspectReturn } from '@/lib/authRecovery';

const mocks = vi.hoisted(() => ({
  track: vi.fn(), resetSignIn: vi.fn(), resetSignUp: vi.fn(), auth: vi.fn()
}));
vi.mock('@vercel/analytics', () => ({ track: mocks.track }));
vi.mock('@vercel/analytics/next', () => ({ Analytics: () => null }));
vi.mock('@clerk/nextjs', () => ({
  useAuth: mocks.auth,
  useClerk: () => ({ client: mocks }),
  SignIn: ({ appearance }: { appearance: { elements: { socialButtonsRoot: string } } }) => (
    typeof appearance.elements.socialButtonsRoot === 'string'
      ? <div className={appearance.elements.socialButtonsRoot}><button>Google</button></div>
      : <input aria-label="Email" />
  ),
  SignUp: () => <div>Register</div>
}));

beforeEach(() => {
  mocks.auth.mockReturnValue({ isLoaded: true, isSignedIn: false });
  window.history.replaceState(null, '', '/sign-in');
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it('detects Back from a provider once, without automatic sign-out or reset', () => {
  render(<AuthEntryForm mode="sign-in" returnPath="/dashboard" />);
  fireEvent.click(screen.getByText('Google'));
  expect(screen.queryByRole('status')).toBeNull();
  fireEvent(window, new Event('pageshow'));
  fireEvent(window, new Event('pageshow'));
  expect(screen.getByRole('status').textContent).toContain('Didn’t finish');
  expect(mocks.track.mock.calls.map(call => call[0])).toEqual(['auth_started', 'auth_interrupted']);
  expect(mocks.resetSignIn).not.toHaveBeenCalled();
});

it('clears both incomplete attempts and handles reset failures without navigating', () => {
  mocks.resetSignUp.mockImplementationOnce(() => { throw new Error('unavailable'); });
  render(<AuthEntryForm mode="sign-up" returnPath="/dashboard" />);
  fireEvent.click(screen.getByText('Restart registration'));
  expect(mocks.resetSignIn).toHaveBeenCalledOnce();
  expect(mocks.resetSignUp).toHaveBeenCalledOnce();
  expect(screen.getByRole('alert').textContent).toContain('Could not restart');
});

it('offers email alone with an explicit route back to social providers', () => {
  render(<AuthEntryForm mode="sign-in" emailOnly returnPath="/dashboard" />);
  expect(screen.getByLabelText('Email')).toBeTruthy();
  expect(screen.queryByText('Google')).toBeNull();
  expect(screen.getByText('Show all sign-in options')).toBeTruthy();
});

it('keeps local destinations and drops external or recursive redirects', () => {
  expect(entryUrl('sign-up', '/account/merge?step=1', true)).toBe('/sign-up?redirect_url=%2Faccount%2Fmerge%3Fstep%3D1&method=email');
  for (const target of ['//example.org', '/a/..//example.org', '/sign-in', 'https://example.org']) {
    expect(entryUrl('sign-in', target)).toBe('/sign-in?redirect_url=%2Fdashboard');
  }
});

it('records a callback error without callback values or credentials', () => {
  window.history.replaceState(null, '', '/sign-in/sso-callback?error=secret&code=secret#secret');
  render(<AuthEntryForm mode="sign-in" returnPath="/dashboard" />);
  expect(mocks.track.mock.calls).toEqual([['auth_callback_error', { flow: 'sign-in' }]]);
  expect(JSON.stringify(sessionStorage)).not.toContain('secret');
  expect(redactAuthUrl({ type: 'pageview', url: location.href }).url).toBe(location.origin + '/sign-in/sso-callback');
});

it('reports recovery once after Clerk confirms a session', () => {
  beginAttempt('sign-up', false, true);
  beginAttempt('sign-up', true);
  mocks.auth.mockReturnValue({ isLoaded: true, isSignedIn: true });
  render(<AuthAnalytics />);
  completeAttempt();
  expect(mocks.track.mock.calls.map(call => call[0])).toEqual(['auth_recovery', 'auth_started', 'auth_completed', 'auth_recovered']);
});

it('does not treat a signed-in session as proof of a linked account', () => {
  beginAttempt('google', true);
  completeAttempt();
  completeAttempt('facebook');
  expect(mocks.track).toHaveBeenCalledTimes(1);
  completeAttempt('google');
  expect(mocks.track).toHaveBeenLastCalledWith('auth_completed', { flow: 'google' });
});

it('expires abandoned attempts and tolerates blocked storage', () => {
  vi.useFakeTimers();
  beginAttempt('sign-in', true);
  vi.advanceTimersByTime(16 * 60 * 1000);
  expect(inspectReturn('sign-in', false)).toBe(false);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error(); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error(); });
  expect(() => beginAttempt('sign-in', true)).not.toThrow();
  expect(inspectReturn('sign-in', false)).toBe(false);
});

it.each([
  ['sign-in', 'Continue with email', '/sign-in?redirect_url=%2Faccount%2Fmerge&method=email'],
  ['sign-up', 'Restart registration', '/sign-up?redirect_url=%2Faccount%2Fmerge']
] as const)('restarts %s with a clean URL and preserves the merge destination', (mode, label, target) => {
  const replace = vi.fn();
  render(<AuthEntryForm mode={mode} returnPath="/account/merge" />);
  const button = screen.getByText(label);
  const fakeWindow = Object.create(window);
  Object.defineProperty(fakeWindow, 'location', { value: { replace } });
  vi.stubGlobal('window', fakeWindow);
  try {
    fireEvent.click(button);
    expect(mocks.resetSignIn).toHaveBeenCalledOnce();
    expect(mocks.resetSignUp).toHaveBeenCalledOnce();
    expect(replace).toHaveBeenCalledWith(target);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('counts one attempt across email verification steps', () => {
  beginAttempt('sign-in', false, true);
  completeAttempt();
  beginAttempt('sign-in', false);
  beginAttempt('sign-in', false);
  completeAttempt();
  expect(mocks.track.mock.calls.map(call => call[0])).toEqual(['auth_recovery', 'auth_started', 'auth_completed', 'auth_recovered']);
});

it('keeps iOS email recovery inside the embedded session', () => {
  render(<AuthEntryForm mode="sign-in" emailOnly lockEmail returnPath="/dashboard" />);
  expect(screen.getByLabelText('Email')).toBeTruthy();
  expect(screen.queryByText('Show all sign-in options')).toBeNull();
  expect(screen.queryByText('Google')).toBeNull();
});
