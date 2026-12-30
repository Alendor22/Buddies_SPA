// Both clients consume the same capability names. StoreKit supplies localized prices.
export const free = ['dogIdentity', 'qr', 'recovery', 'sightings', 'safetyAlerts',
  'readRecords', 'basicHealth', 'buddies', 'directMessages', 'walkInvites'] as const;
export const premium = ['healthReminders', 'caregiverAccess', 'documentStorage',
  'passportExport', 'customIdentity'] as const;
export type Capability = typeof free[number] | typeof premium[number];

export type Subscription = {
  status: 'active' | 'grace' | 'expired' | 'revoked' | 'retry';
  until: number;
  renews: boolean;
  productId: string;
};

export function entitlements(subscription: Subscription | null, now = Date.now()) {
  const plus = !!subscription && ['active', 'grace'].includes(subscription.status)
    && subscription.until > now;
  const capabilities: Capability[] = plus ? [...free, ...premium] : [...free];
  return { plan: plus ? 'plus' : 'free', capabilities, subscription };
}
