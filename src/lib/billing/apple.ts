import { sign } from 'node:crypto';
import type { Subscription } from './policy';

export function appleConfig() {
  const { APPLE_BILLING_ENV: environment, APPLE_BUNDLE_ID: bundleId,
    APPLE_ISSUER_ID: issuer, APPLE_KEY_ID: keyId, APPLE_PRIVATE_KEY: key,
    APPLE_PLUS_MONTHLY: monthly, APPLE_PLUS_ANNUAL: annual } = process.env;
  if ((environment !== 'Production' && environment !== 'Sandbox') ||
      !bundleId || !issuer || !keyId || !key || !monthly || !annual || monthly === annual) return null;
  return { environment, bundleId, issuer, keyId, key, monthly, annual };
}

type Config = NonNullable<ReturnType<typeof appleConfig>>;
function authorization(config: Config) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'ES256', kid: config.keyId, typ: 'JWT' });
  const claims = encode({ iss: config.issuer, iat: now, exp: now + 300,
    aud: 'appstoreconnect-v1', bid: config.bundleId });
  const input = header + '.' + claims;
  const signature = sign('sha256', Buffer.from(input), {
    key: config.key.replace(/\\n/g, '\n'), dsaEncoding: 'ieee-p1363'
  });
  return 'Bearer ' + input + '.' + signature.toString('base64url');
}

// Only decode fields from Apple's live authenticated HTTPS response.
// Never pass client receipts, webhook data or other untrusted JWS here.
function appleFields(value: string): Record<string, unknown> {
  const parts = value.split('.');
  if (parts.length !== 3) throw new Error('Invalid Apple response');
  return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
}

type Item = { originalTransactionId: string; status: number;
  signedTransactionInfo: string; signedRenewalInfo: string };

export async function lookup(config: Config, originalId: string, token: string): Promise<Subscription | null> {
  if (!/^\d{1,32}$/.test(originalId)) return null;
  const host = config.environment === 'Production' ? 'api.storekit.apple.com' : 'api.storekit-sandbox.apple.com';
  const response = await fetch('https://' + host + '/inApps/v1/subscriptions/' + originalId, {
    headers: { Authorization: authorization(config) }, cache: 'no-store',
    redirect: 'error', signal: AbortSignal.timeout(6000)
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Apple status unavailable');
  const body: { bundleId: string; environment: string; data: { lastTransactions: Item[] }[] } = await response.json();
  if (body.bundleId !== config.bundleId || body.environment !== config.environment) return null;
  for (const item of body.data.flatMap(group => group.lastTransactions)) {
    if (item.originalTransactionId !== originalId) continue;
    const tx = appleFields(item.signedTransactionInfo);
    const renewal = appleFields(item.signedRenewalInfo);
    const productId = tx.productId;
    if (tx.bundleId !== config.bundleId || tx.environment !== config.environment ||
        tx.originalTransactionId !== originalId || renewal.originalTransactionId !== originalId ||
        typeof tx.appAccountToken !== 'string' || tx.appAccountToken.toLowerCase() !== token.toLowerCase() ||
        typeof productId !== 'string' || ![config.monthly, config.annual].includes(productId)) continue;
    const statuses: Record<number, Subscription['status']> = {
      1: 'active', 2: 'expired', 3: 'retry', 4: 'grace', 5: 'revoked'
    };
    const status = tx.revocationDate != null ? 'revoked' : statuses[item.status];
    const until = status === 'grace' ? renewal.gracePeriodExpiresDate : tx.expiresDate;
    if (!status || typeof until !== 'number' || !Number.isSafeInteger(until)) continue;
    return { status, until, productId, renews: renewal.autoRenewStatus === 1 };
  }
  return null;
}
