import { expect, test } from '@playwright/test';

test('production manifest, public-only cache and offline connection page', async ({
  page,
  context,
}) => {
  await page.goto('/');
  const manifest = await (
    await page.request.get('/manifest.webmanifest')
  ).json();
  expect(manifest).toMatchObject({
    name: 'LeaseGuard',
    display: 'standalone',
    start_url: '/',
    scope: '/',
  });
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toContain(
    '512x512',
  );
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>(resolve =>
        navigator.serviceWorker.addEventListener(
          'controllerchange',
          () => resolve(),
          { once: true },
        ),
      );
  });
  await page.route('**/api/private-cache-probe', route =>
    route.fulfill({
      body: '{"private":"synthetic"}',
      contentType: 'application/json',
    }),
  );
  await page.evaluate(async () => {
    await fetch('/api/private-cache-probe', {
      headers: { Authorization: 'Bearer synthetic-test-only' },
    });
  });
  const urls = await page.evaluate(async () => {
    const result: string[] = [];
    for (const key of await caches.keys()) {
      for (const req of await (await caches.open(key)).keys())
        result.push(new URL(req.url).pathname);
    }
    return result;
  });
  expect(urls).toContain('/offline.html');
  expect(urls).toContain('/theme-init.js');
  expect(urls.length).toBeGreaterThan(4);
  expect(
    urls.every(url => /^\/(assets\/|icons\/|offline\.(html|css)$|theme-init\.js$)/.test(url)),
  ).toBe(true);
  expect(urls).not.toContain('/api/private-cache-probe');
  await page.evaluate(() => localStorage.setItem('leaseguard.desktopTheme', 'dark'));
  await context.setOffline(true);
  await page.goto('/tenant/inspection/synthetic-offline-check');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(
    page.getByRole('heading', { name: 'Connection unavailable' }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Private records and photographs are not stored for offline access.',
      { exact: false },
    ),
  ).toBeVisible();
});
