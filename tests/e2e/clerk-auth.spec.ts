import { expect, test } from '@playwright/test';

import { createTestPrismaClient } from '../support/test-database';
const prisma = createTestPrismaClient();
const clerkApiBase = 'https://api.clerk.com/v1';
let clerkUserId = '';
let buddiesUserId = '';
let testEmail = '';

async function clerkApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) {
    throw new Error('CLERK_SECRET_KEY is required for Clerk end-to-end tests');
  }

  const response = await fetch(`${clerkApiBase}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
      ...init.headers
    }
  });

  if (!response.ok) {
    throw new Error(
      `Clerk API ${init.method ?? 'GET'} ${path} failed with HTTP ${response.status}: ${await response.text()}`
    );
  }

  return response.json() as Promise<T>;
}

async function createClerkUser(email: string, password: string) {
  return clerkApi<{ id: string }>('/users', {
    method: 'POST',
    body: JSON.stringify({
      email_address: [email],
      password,
      first_name: 'Clerk',
      last_name: 'Journey'
    })
  });
}

async function createSignInTicket(userId: string) {
  return clerkApi<{ token: string }>('/sign_in_tokens', {
    method: 'POST',
    body: JSON.stringify({
      user_id: userId,
      expires_in_seconds: 300
    })
  });
}

async function deleteClerkUser(userId: string) {
  if (!userId) return;
  await clerkApi(`/users/${userId}`, { method: 'DELETE' }).catch(() => undefined);
}

test.afterEach(async () => {
  if (buddiesUserId) {
    await prisma.user.deleteMany({ where: { id: buddiesUserId } });
  }
  await deleteClerkUser(clerkUserId);
  clerkUserId = '';
  buddiesUserId = '';
  testEmail = '';
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

test.describe('Clerk authentication', () => {
  test('renders the Clerk sign-in and sign-up experiences', async ({ page }) => {
    await page.goto('/sign-in');
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByText(/sign in/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /continue with google/i })).toBeVisible();

    await page.goto('/sign-up');
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByText(/create your account/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /continue with google/i })).toBeVisible();
  });

  test('verifies and links an existing Buddies identity before signing out', async ({ page }) => {
    test.setTimeout(120_000);
    const suffix = Date.now().toString(36);
    testEmail = `e2e+clerk_test_${suffix}@example.com`;
    const password = 'Buddies-clerk-test-123!';

    const buddiesUser = await prisma.user.create({
      data: {
        displayName: 'Existing Buddies Parent',
        email: testEmail,
        emailVerifiedAt: new Date()
      }
    });
    buddiesUserId = buddiesUser.id;

    const clerkUser = await createClerkUser(testEmail, password);
    clerkUserId = clerkUser.id;
    const ticket = await createSignInTicket(clerkUserId);

    await page.goto(
      `/sign-in?__clerk_ticket=${encodeURIComponent(ticket.token)}&redirect_url=${encodeURIComponent('/dashboard')}`
    );
    await expect(page).toHaveURL(/\/account\/social-login(?:\?|$)/, { timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'Verify your profile connection' })).toBeVisible();
    await page.getByRole('button', { name: 'Send verification code' }).click();
    await page.getByLabel('Verification code').fill('424242');
    await page.getByRole('button', { name: 'Verify code' }).click();
    await page.getByRole('button', { name: 'Confirm profile connection' }).click();
    await expect(page).toHaveURL(/\/dashboard(?:\?|$)/, { timeout: 30_000 });
    await expect(page.getByText(/dashboard/i).first()).toBeVisible();

    await expect.poll(async () => {
      const linked = await prisma.user.findUnique({
        where: { id: buddiesUserId },
        select: { clerkId: true }
      });
      return linked?.clerkId;
    }).toBe(clerkUserId);

    // Exercise the pack composer and suggested dog cards at a phone width.
    const otherUser = await prisma.user.create({
      data: { displayName: 'Mobile Card Fixture', email: `mobile-card-${suffix}@example.test`, emailVerifiedAt: new Date() }
    });
    try {
      const ownDog = await prisma.dog.create({
        data: { ownerId: buddiesUserId, name: 'Cow face', slug: `cow-face-${suffix}` }
      });
      const otherDog = await prisma.dog.create({
        data: { ownerId: otherUser.id, name: `Stuyvesant Long Named Bulldog ${suffix}`, breed: 'American Staffordshire Terrier', slug: `stuy-bulldog-${suffix}` }
      });
      const created = await page.request.post('/api/social/packs', {
        data: { action: 'create', name: `Stuy Bullies ${suffix}`, dogId: ownDog.id }
      });
      expect(created.status()).toBe(201);
      const { packId } = await created.json() as { packId: string };
      const conversation = await prisma.conversation.findUniqueOrThrow({ where: { dogPackId: packId } });

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/dashboard/messages?conversation=${conversation.id}`);
      await expect(page.getByText(/No other members have joined yet/)).toBeVisible();
      await page.getByLabel('Message', { exact: true }).fill('Hello from the pack');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(page.locator('p').filter({ hasText: /^Hello from the pack$/ })).toBeVisible();

      await page.goto(`/dashboard/buddies?q=${encodeURIComponent(otherDog.name)}`);
      const card = page.locator('#dog-search-results article').filter({ has: page.getByRole('heading', { name: otherDog.name, exact: true }) });
      await expect(card).toBeVisible();
      await expect.poll(() => card.evaluate((element) => {
        const cardBounds = element.getBoundingClientRect();
        const sectionBounds = element.closest('section')!.getBoundingClientRect();
        const controls = Array.from(element.querySelectorAll('select, input, button'));
        return cardBounds.left >= sectionBounds.left && cardBounds.right <= sectionBounds.right
          && cardBounds.right <= document.documentElement.clientWidth
          && controls.every((control) => control.getBoundingClientRect().right <= cardBounds.right);
      })).toBe(true);
    } finally {
      await prisma.user.deleteMany({ where: { id: otherUser.id } });
    }

    // Reopening auth entry pages with an active session must leave the blank form behind.
    await page.goto('/sign-in?redirect_url=%2Faccount%2Fmerge');
    await expect(page).toHaveURL(/\/account\/merge(?:\?|$)/, { timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'Merge Buddies profiles' })).toBeVisible();
    await page.goto('/sign-up');
    await expect(page).toHaveURL(/\/dashboard(?:\?|$)/, { timeout: 30_000 });

    await page.goto('/logout');
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/sign-in(?:\/|\?|$)/);
  });
});
