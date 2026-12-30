import { prisma } from '@/lib/db';
import { appleConfig, lookup } from './apple';
import { entitlements, free, type Capability } from './policy';

export async function accountAccess(userId: string) {
  const config = appleConfig();
  if (!config) return { ...entitlements(null), configured: false };
  const where = { userId_environment: { userId, environment: config.environment } };
  const account = await prisma.billingAccount.findUnique({ where });
  const subscription = account?.originalTransactionId
    ? await lookup(config, account.originalTransactionId, account.appAccountToken) : null;
  return { ...entitlements(subscription), configured: true };
}

// Call only after authentication and resource ownership checks.
export async function canUse(userId: string, feature: Capability) {
  if (free.some(name => name === feature)) return true;
  return (await accountAccess(userId)).capabilities.includes(feature);
}

export async function preparePurchase(userId: string) {
  const config = appleConfig();
  if (!config) return null;
  const key = { userId, environment: config.environment };
  const account = await prisma.billingAccount.upsert({
    where: { userId_environment: key }, create: key, update: {},
    select: { appAccountToken: true }
  });
  return { ...account, monthly: config.monthly, annual: config.annual };
}

export async function restore(userId: string, originalId: string) {
  const config = appleConfig();
  if (!config) return null;
  const where = { userId_environment: { userId, environment: config.environment } };
  const account = await prisma.billingAccount.findUnique({ where });
  if (!account) return null;
  const subscription = await lookup(config, originalId, account.appAccountToken);
  if (!subscription) return null;
  const access = entitlements(subscription);
  // Replaying an expired purchase must never displace a current subscription.
  if (access.plan !== 'plus') return null;
  await prisma.billingAccount.update({ where, data: { originalTransactionId: originalId } });
  return access;
}
