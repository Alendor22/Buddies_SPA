import { describe, expect, it } from 'vitest';
import { entitlements, free, premium, type Subscription } from '../../src/lib/billing/policy';

const paid: Subscription = { status: 'active', until: 200, renews: false, productId: 'monthly' };

describe('shared subscription access', () => {
  it('keeps cancelled subscriptions active through the paid term', () => {
    expect(entitlements(paid, 199).capabilities).toEqual([...free, ...premium]);
    expect(entitlements(paid, 200).capabilities).toEqual([...free]);
  });

  it.each(['revoked', 'retry', 'expired'] as const)('removes premium rights for %s', status => {
    expect(entitlements({ ...paid, status }, 100).plan).toBe('free');
  });

  it('honours a verified grace period only until its deadline', () => {
    const grace = { ...paid, status: 'grace' as const };
    expect(entitlements(grace, 199).plan).toBe('plus');
    expect(entitlements(grace, 200).plan).toBe('free');
  });

  it('retains records and recovery access without a subscription', () => {
    expect(entitlements(null).capabilities).toEqual(expect.arrayContaining(['readRecords', 'recovery', 'qr', 'sightings']));
  });
});
