import { test, expect } from '@playwright/test';

test('login page shows a labelled sign-in form', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'TimeSync' })).toBeVisible();
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /sign in/i })).toBeEnabled();
});

test('forgot-password is reachable from login', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: /forgot your password/i }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await expect(page.getByLabel('Email address')).toBeVisible();
});

for (const path of ['/', '/schedule', '/time-off', '/my-schedule', '/settings']) {
  test(`signed-out visit to ${path} goes to login`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  });
}

for (const [from, to] of [['/analytics', '/reports'], ['/copilot', '/schedule'], ['/locations', '/settings?section=locations']]) {
  test(`${from} redirects to ${to}`, async ({ request }) => {
    const res = await request.get(from, { maxRedirects: 0 });
    expect([307, 308]).toContain(res.status());
    expect(res.headers()['location']).toBe(to);
  });
}

test('a theme is applied to the page colours', async ({ page }) => {
  await page.goto('/login');
  const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-600').trim());
  expect(accent).toMatch(/^\d+ \d+ \d+$/);
});

test('login page has no horizontal scroll', async ({ page }) => {
  await page.goto('/login');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
