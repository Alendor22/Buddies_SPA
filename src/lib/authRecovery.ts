import { track } from '@vercel/analytics';
import { authReturnPath } from '@/lib/authEntry';

type Mode = 'sign-in' | 'sign-up';
type Flow = Mode | 'google' | 'facebook';
type EventName = 'started' | 'interrupted' | 'callback_error' | 'recovery' | 'completed' | 'recovered' | 'connection_error';
type Attempt = { flow: Flow; at: number; recovering: boolean; external: boolean; reported: boolean; started: boolean };

// Tab-local hints only. Never use these for authorization or account linking.
const key = 'buddies.auth.attempt.v1';
const lifetime = 15 * 60 * 1000;

export function recordAuth(event: EventName, flow: Flow) {
  try { track('auth_' + event, { flow }); } catch { /* Analytics must never block sign-in. */ }
}

function save(attempt: Attempt | null) {
  try {
    if (attempt) sessionStorage.setItem(key, JSON.stringify(attempt));
    else sessionStorage.removeItem(key);
  } catch { /* Recovery controls also work without storage. */ }
}

function current(): Attempt | null {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!data) return null;
    const age = Date.now() - data.at;
    if (['sign-in', 'sign-up', 'google', 'facebook'].includes(data.flow) &&
        age >= 0 && age < lifetime && typeof data.recovering === 'boolean' &&
        typeof data.external === 'boolean' && typeof data.reported === 'boolean' && typeof data.started === 'boolean') return data;
  } catch { /* Invalid or unavailable storage. */ }
  save(null);
  return null;
}

export function beginAttempt(flow: Flow, external: boolean, restart = false) {
  const prior = current();
  const recovering = restart || (prior?.flow === flow && prior.recovering);
  if (restart) recordAuth('recovery', flow);
  const started = external || !restart;
  if (started && (prior?.flow !== flow || prior.reported || external || !prior.started)) recordAuth('started', flow);
  save({ flow, at: Date.now(), recovering, external, started, reported: false });
}

export function inspectReturn(flow: Flow, callbackError: boolean) {
  const attempt = current();
  const same = attempt?.flow === flow;
  if (!callbackError && !(same && attempt.external)) return false;
  if (!same || !attempt.reported) {
    recordAuth(callbackError ? 'callback_error' : 'interrupted', flow);
    save({ flow, at: Date.now(), recovering: same && attempt.recovering, external: true, started: true, reported: true });
  }
  return true;
}

export function completeAttempt(link?: 'google' | 'facebook') {
  const attempt = current();
  if (!attempt?.started) return;
  if (link ? attempt.flow !== link : !['sign-in', 'sign-up'].includes(attempt.flow)) return;
  save(null);
  recordAuth('completed', attempt.flow);
  if (attempt.recovering) recordAuth('recovered', attempt.flow);
}

export function pendingProvider() {
  const flow = current()?.flow;
  return flow === 'google' || flow === 'facebook' ? flow : null;
}

export function entryUrl(mode: Mode, destination: string, email = false) {
  const params = new URLSearchParams({ redirect_url: authReturnPath(destination) });
  if (email) params.set('method', 'email');
  return '/' + mode + '?' + params;
}
