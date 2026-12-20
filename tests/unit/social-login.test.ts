import { describe, expect, it } from 'vitest';
import { pendingSocialLogins, sameSocialLoginIds, verifiedSocialLogins } from '@/lib/socialLogin';

describe('social login review', () => {
  it('uses only verified Google and Facebook account identifiers', () => {
    expect(verifiedSocialLogins([
      { id: 'google-id', externalAccountId: 'eac_google', provider: 'oauth_google', verification: { status: 'verified' } },
      { id: 'facebook-id', provider: 'facebook', verification: { status: 'verified' } },
      { id: 'pending', provider: 'facebook', verification: { status: 'unverified' } },
      { id: 'other', provider: 'github', verification: { status: 'verified' } }
    ])).toEqual([{ id: 'eac_google', provider: 'google' }, { id: 'facebook-id', provider: 'facebook' }]);
  });

  it('requires approval for each new provider identity', () => {
    const accounts = [{ id: 'g', provider: 'google' }, { id: 'f', provider: 'facebook' }] as const;
    expect(pendingSocialLogins([...accounts], ['g'])).toEqual([accounts[1]]);
    expect(sameSocialLoginIds(['f', 'g'], ['g', 'f'])).toBe(true);
    expect(sameSocialLoginIds(['f', 'f'], ['f', 'g'])).toBe(false);
    expect(sameSocialLoginIds(['f'], ['g'])).toBe(false);
  });
});
