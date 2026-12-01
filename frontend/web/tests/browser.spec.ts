import { test, expect, type Page } from '@playwright/test';
async function fixtureLogin(page: Page, role: 'landlord' | 'tenant') {
  const email = `${role}@example.invalid`,
    uid = `web-${role}-fixture`;
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${part({ alg: 'none', typ: 'JWT' })}.${part({
    sub: uid,
    user_id: uid,
    email,
    email_verified: true,
    auth_time: Math.floor(Date.now() / 1000),
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    firebase: { sign_in_provider: 'password' },
  })}.fixture`;
  await page.route('https://identitytoolkit.googleapis.com/**', async route => {
    await route.fulfill({
      json: route.request().url().includes('lookup')
        ? {
            users: [
              {
                localId: uid,
                email,
                emailVerified: true,
                displayName: 'Web Fixture',
                providerUserInfo: [{ providerId: 'password', email }],
                passwordUpdatedAt: Date.now(),
              },
            ],
          }
        : {
            localId: uid,
            email,
            idToken: token,
            refreshToken: 'synthetic-refresh',
            expiresIn: '3600',
            registered: true,
          },
    });
  });
  const requests: string[] = [];
  await page.route(
    'https://leaseguard-api-dyrb.onrender.com/api/**',
    async route => {
      const r = route.request();
      requests.push(r.url());
      expect(r.headers().cookie).toBeUndefined();
      expect(r.headers().authorization).toBe(`Bearer ${token}`);
      const path = new URL(r.url()).pathname;
      let data: object = {};
      if (path.includes('/auth/'))
        data = {
          user: {
            id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
            email,
            name: 'Web Fixture',
            role,
          },
        };
      else if (path === '/api/landlord/state/')
        data = { consented: true, properties: [], activity: [] };
      else if (path === '/api/tenant/state/')
        data = {
          consented: true,
          welcomed: true,
          baselineReviewed: false,
          movePhotos: {},
          unit: null,
          details: null,
          pendingInvite: null,
        };
      else if (path.includes('/guided-inspections/'))
        data = { inspections: [], next: null };
      else if (path.includes('notifications'))
        data = { notifications: [], next: null, unread_count: 0 };
      else if (path.includes('maintenance'))
        data = { requests: [], next: null, units: [] };
      await route.fulfill({ json: data });
    },
  );
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page
    .getByLabel('Password', { exact: true })
    .fill('synthetic-fixture-only');
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  return requests;
}
test('shared forms, validation, browser history and protected URLs', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/tenant/inspection/unknown');
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await expect(
    page.getByText('Enter your email address.', { exact: true }),
  ).toBeVisible();
  await page.getByText('Register', { exact: true }).click();
  await expect(page).toHaveURL(/register/);
  await page.reload();
  await expect(page.getByLabel('Full name', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
  await page.goForward();
  await expect(page.getByLabel('Full name', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
test('existing login design fits six mobile/tablet/desktop widths', async ({
  page,
}, info) => {
  await page.goto('/');
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
  for (const width of [375, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    if (info.project.name === 'chromium' && [390, 1440].includes(width))
      await page.screenshot({
        path: `test-results/login-${width}.png`,
        fullPage: true,
      });
  }
});
test('landlord bearer transport, navigation, refresh and logout', async ({
  page,
}) => {
  const requests = await fixtureLogin(page, 'landlord');
  await expect(
    page.getByRole('button', { name: '+ Add property', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('Log out', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Log out', { exact: true })).toBeVisible();
  await page.getByText('Log out', { exact: true }).click();
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
  expect(requests.some(u => u.includes('/landlord/state/'))).toBe(true);
});
test('tenant bearer transport and empty assignment states', async ({
  page,
}) => {
  await fixtureLogin(page, 'tenant');
  await expect(
    page.getByText('No assigned inspections yet', { exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Inspections', exact: true }).click();
  await expect(page.getByText('Need a repair?', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Need a repair?', { exact: true })).toBeVisible();
});
test('camera denial is visible; camera-only capture has no file chooser', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: () =>
        Promise.reject(new DOMException('Denied', 'NotAllowedError')),
    });
    const picker = await import('/imagePicker.ts');
    (window as unknown as { cameraResult: unknown }).cameraResult =
      picker.launchCamera({ mediaType: 'photo' });
  });
  await expect(page.getByText(/Camera permission denied/)).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('photo validation rejects invalid types and oversized files', async ({
  page,
}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { validatePhoto } = await import('/imagePicker.ts');
    const messages = [];
    for (const blob of [
      new Blob(['invalid'], { type: 'text/plain' }),
      new Blob([new Uint8Array(8 * 1024 * 1024 + 1)], { type: 'image/jpeg' }),
    ]) {
      try {
        await validatePhoto(blob);
        messages.push('unexpected');
      } catch (e) {
        messages.push((e as Error).message);
      }
    }
    return messages;
  });
  expect(result).toHaveLength(2);
  expect(result.every(x => x.includes('8 MB'))).toBe(true);
});
test('synthetic webcam capture, retake and confirmation', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Chromium supplies the deterministic fake camera.',
  );
  await page.context().grantPermissions(['camera']);
  await page.goto('/');
  await page.evaluate(async () => {
    const { launchCamera } = await import('/imagePicker.ts');
    (window as unknown as { cameraResult: unknown }).cameraResult =
      launchCamera({ mediaType: 'photo' });
  });
  await page
    .getByRole('button', { name: 'Capture photo', exact: true })
    .click();
  await expect(page.getByAltText('Captured photo preview')).toBeVisible();
  await page.getByRole('button', { name: 'Retake', exact: true }).click();
  await page
    .getByRole('button', { name: 'Capture photo', exact: true })
    .click();
  await page.getByRole('button', { name: 'Use photo', exact: true }).click();
  const result = await page.evaluate(
    async () =>
      await (
        window as unknown as {
          cameraResult: Promise<{ assets: { type: string; width: number }[] }>;
        }
      ).cameraResult,
  );
  expect(result.assets[0].type).toBe('image/jpeg');
  expect(result.assets[0].width).toBeGreaterThan(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('permitted file selection returns a validated photo preview', async ({
  page,
}) => {
  await page.goto('/');
  const jpeg = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 24;
    c.getContext('2d')!.fillRect(0, 0, 32, 24);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(async () => {
    const picker = await import('/imagePicker.ts');
    (window as unknown as { selected: unknown }).selected =
      picker.launchImageLibrary({ mediaType: 'photo', selectionLimit: 1 });
  });
  await (
    await chooser
  ).setFiles({
    name: 'synthetic.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(jpeg, 'base64'),
  });
  const selected = await page.evaluate(
    async () =>
      await (
        window as unknown as {
          selected: Promise<{
            assets: { type: string; width: number; height: number }[];
          }>;
        }
      ).selected,
  );
  expect(selected.assets[0]).toMatchObject({
    type: 'image/jpeg',
    width: 32,
    height: 24,
  });
});
