import { expect, it, vi } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { lookup } from '@/lib/billing/apple';

const config = { environment: 'Sandbox', issuer: 'test', bundleId: 'example.buddies',
  keyId: 'fixture', monthly: 'month', annual: 'year',
  key: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'pem', type: 'pkcs8' }).toString() };
const fields = { originalTransactionId: '232', appAccountToken: 'customer', bundleId: config.bundleId,
  environment: 'Sandbox', expiresDate: 100, productId: 'year' };
function fixture(status: number, overrides: object = {}) {
  const encode = (data: object) => 'fixture.' + Buffer.from(JSON.stringify(data)).toString('base64url') + '.fixture';
  const http = vi.fn(async () => Response.json({
    environment: 'Sandbox', bundleId: config.bundleId,
    data: [{ lastTransactions: [{ originalTransactionId: '232', status,
      signedTransactionInfo: encode({ ...fields, ...overrides }),
      signedRenewalInfo: encode({ originalTransactionId: '232', autoRenewStatus: 0, gracePeriodExpiresDate: 120 })
    }] }]
  }));
  vi.stubGlobal('fetch', http);
  return http;
}

it('uses only the configured Apple environment and matching account', async () => {
  const http = fixture(1);
  expect(await lookup(config, '232', 'other')).toBeNull();
  expect(await lookup(config, '232', 'customer')).toMatchObject({ status: 'active', renews: false });
  expect(http).toHaveBeenCalledWith('https://api.storekit-sandbox.apple.com/inApps/v1/subscriptions/232', expect.objectContaining({ redirect: 'error' }));
});

it.each([{ productId: 'unrelated' }, { environment: 'Production' }, { bundleId: 'other' }])('rejects a mismatched transaction %j', async fields => {
  fixture(1, fields);
  expect(await lookup(config, '232', 'customer')).toBeNull();
});

it('uses the grace deadline and honours refunds', async () => {
  fixture(4);
  expect(await lookup(config, '232', 'customer')).toMatchObject({ status: 'grace', until: 120 });
  fixture(1, { revocationDate: 40 });
  expect(await lookup(config, '232', 'customer')).toMatchObject({ status: 'revoked' });
});
