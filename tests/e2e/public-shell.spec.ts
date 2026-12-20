import { expect, test } from '@playwright/test';

test.describe('public application shell', () => {
  test('loads the product promise and public navigation', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle(/Buddies/);
    await expect(page.getByRole('heading', {
      level: 1,
      name: 'Your dog community, visualized in the real world.'
    })).toBeVisible();

    const featuresButton = page.getByRole('button', { name: 'Features' });
    await expect(featuresButton).toBeVisible();
    await expect(featuresButton).toHaveAttribute('aria-expanded', 'false');
    await featuresButton.click();

    const featuresNav = page.getByRole('navigation', { name: 'Features' });
    await expect(featuresNav).toBeVisible();

    const mapsToggle = featuresNav.getByRole('button', { name: 'Maps' });
    await expect(mapsToggle).toBeVisible();
    await expect(mapsToggle).toHaveAttribute('aria-expanded', 'false');
    await mapsToggle.click();
    await expect(featuresNav.getByRole('link', { name: 'Live map' })).toHaveAttribute('href', '/map');

    await expect(featuresNav.getByRole('link', { name: 'Scanner' })).toHaveAttribute('href', '/scanner');
    await expect(featuresNav.getByRole('link', { name: 'Profiles' })).toHaveAttribute('href', '/dogs');

    const accountActions = page.getByRole('button', { name: 'Account actions' });
    await expect(accountActions).toBeVisible();
    await expect(accountActions).toHaveAttribute('aria-expanded', 'false');
    await accountActions.click();
    await expect(page.getByRole('menuitem', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
    await expect(page.getByRole('menuitem', { name: 'Create account' })).toHaveAttribute('href', '/sign-up');
  });

  test('keeps mobile features and recent navigation free of the Stack overlay', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const features = page.getByRole('button', { name: 'Features' });
    await expect(features).toBeVisible();
    await features.click();
    const nav = page.getByRole('navigation', { name: 'Features' });
    await expect(nav).toBeVisible();
    await nav.getByRole('link', { name: 'Scanner' }).click();
    await expect(page).toHaveURL(/\/scanner(?:\?|$)/);
    await expect(features).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stack', exact: true })).toHaveCount(0);

    await features.click();
    await expect(nav).toBeVisible();
    await features.click();
    await page.getByRole('button', { name: 'Scan Dog Tag' }).click();
    await expect(page.getByRole('link', { name: 'Home', exact: true }).first()).toBeVisible();
  });

  test('redirects an anonymous visitor to Clerk for protected dog creation', async ({ page }) => {
    await page.goto('/dogs/new');

    await expect(page).toHaveURL(/\/sign-in(?:\/|\?|$)/);
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByText(/sign in/i).first()).toBeVisible();
  });

  test('keeps legacy authentication links compatible with Clerk', async ({ page }) => {
    await page.goto('/auth/register');
    await expect(page).toHaveURL(/\/sign-up(?:\/|\?|$)/);

    await page.goto('/auth/login');
    await expect(page).toHaveURL(/\/sign-in(?:\/|\?|$)/);
  });
});
