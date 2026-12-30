import { accountAccess } from '@/lib/billing/service';

export default async function AccountPlan({ userId }: { userId: string }) {
  const access = await accountAccess(userId).catch(() => null);
  const subscription = access?.subscription;
  return (
    <section className="mt-6 rounded-2xl border bg-white p-5">
      <h2 className="font-semibold">{!access ? 'Plan temporarily unavailable' :
        access.plan === 'plus' ? 'Buddies Plus' : 'Buddies Free'}</h2>
      {subscription && access?.plan === 'plus' && (
        <p>{subscription.status === 'grace' ? 'Billing grace period ends' :
          subscription.renews ? 'Renews' : 'Access ends'} {new Date(subscription.until).toLocaleDateString('en-GB', { timeZone: 'UTC' })}</p>
      )}
      <p className="text-sm text-slate-600">Dog ID, recovery tools and access to existing records are free.</p>
      {subscription && <a className="mt-3 inline-block underline" href="https://apps.apple.com/account/subscriptions">Manage Apple subscription</a>}
    </section>
  );
}
