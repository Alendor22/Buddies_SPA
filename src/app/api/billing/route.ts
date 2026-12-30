import { getCurrentUser } from '@/lib/auth';
import { accountAccess, preparePurchase, restore } from '@/lib/billing/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return reply({ error: 'Sign in required' }, 401);
  try {
    return reply(await accountAccess(user.id));
  } catch {
    return reply({ error: 'Subscription status temporarily unavailable' }, 503);
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return reply({ error: 'Sign in required' }, 401);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return reply({ error: 'JSON required' }, 415);
  }
  const input = await request.json().catch(() => null);
  try {
    if (input?.action === 'prepare') {
      const products = await preparePurchase(user.id);
      return products ? reply(products) : reply({ error: 'Purchases unavailable' }, 503);
    }
    if (input?.action !== 'restore' || typeof input.originalTransactionId !== 'string' ||
        !/^\d{1,32}$/.test(input.originalTransactionId)) {
      return reply({ error: 'Invalid purchase request' }, 400);
    }
    const access = await restore(user.id, input.originalTransactionId);
    return access ? reply(access) : reply({ error: 'No matching active subscription' }, 403);
  } catch {
    return reply({ error: 'Subscription service temporarily unavailable' }, 503);
  }
}
