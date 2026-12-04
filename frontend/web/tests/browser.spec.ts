import { test, expect, type Page } from '@playwright/test';
import { guidedFixture } from '../../testFixtures/guided';
const pageErrors = new WeakMap<Page, string[]>();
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
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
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
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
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
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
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
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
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
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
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
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
  const jpeg = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 24;
    c.getContext('2d')!.fillRect(0, 0, 32, 24);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  await page.evaluate(async () => {
    const picker = await import('/imagePicker.ts');
    const button = document.createElement('button');
    button.textContent = 'Select synthetic photo';
    button.onclick = () => {
      (window as unknown as { selected: unknown }).selected =
        picker.launchImageLibrary({ mediaType: 'photo', selectionLimit: 1 });
    };
    document.body.append(button);
  });
  await page
    .getByRole('button', { name: 'Select synthetic photo', exact: true })
    .click();
  await page
    .getByLabel('Select JPEG or PNG photos', { exact: true })
    .setInputFiles({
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
  expect(selected).toHaveProperty('assets');
  expect(selected.assets[0]).toMatchObject({
    type: 'image/jpeg',
    width: 32,
    height: 24,
  });
});

test('private baseline image retries with bearer auth and is revoked on logout', async ({
  page,
}) => {
  await fixtureLogin(page, 'tenant');
  await expect(
    page.getByText('No assigned inspections yet', { exact: true }),
  ).toBeVisible();
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 24;
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  await page.route(
    '**/api/guided-inspections/units/fixture-unit/approved-baseline/',
    route =>
      route.fulfill({
        json: {
          baseline: {
            id: 'baseline',
            unit_id: 'fixture-unit',
            unit: '101',
            property: 'Synthetic house',
            approved_at: new Date().toISOString(),
            template_version: 1,
            photos: [
              {
                id: 'photo',
                room: 'Entry',
                step_id: 'entry',
                slot: 0,
                state: 'ready',
              },
            ],
          },
        },
      }),
  );
  let attempts = 0;
  await page.route(
    '**/api/guided-inspections/units/fixture-unit/approved-baseline/baseline/photos/photo/',
    async route => {
      expect(route.request().headers().authorization).toMatch(/^Bearer /);
      expect(route.request().headers().cookie).toBeUndefined();
      attempts++;
      if (attempts === 1)
        await route.fulfill({
          status: 503,
          json: { detail: 'Synthetic outage' },
        });
      else
        await route.fulfill({
          contentType: 'image/jpeg',
          body: Buffer.from(jpeg, 'base64'),
        });
    },
  );
  await page.goto('/tenant/baseline/fixture-unit');
  await expect(
    page.getByText('Photo unavailable', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Retry Entry photo', exact: true })
    .click();
  const image = page.locator('img[src^="blob:"]').first();
  await expect(image).toBeAttached();
  const blobUrl = await image.getAttribute('src');
  expect(attempts).toBe(2);
  await page
    .getByRole('button', { name: 'Back to dashboard', exact: true })
    .click();
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(async uri => {
      try {
        await fetch(uri!);
        return false;
      } catch {
        return true;
      }
    }, blobUrl),
  ).toBe(true);
});

test('cancelled camera request stops a late permission stream', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const state = window as unknown as {
      releaseCamera: () => void;
      stopped: number;
      cameraResult: unknown;
    };
    state.stopped = 0;
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: () =>
        new Promise(resolve => {
          state.releaseCamera = () =>
            resolve({ getTracks: () => [{ stop: () => state.stopped++ }] });
        }),
    });
    const picker = await import('/imagePicker.ts');
    state.cameraResult = picker.launchCamera({ mediaType: 'photo' });
  });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.evaluate(() => {
    (window as unknown as { releaseCamera: () => void }).releaseCamera();
  });
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { stopped: number }).stopped),
    )
    .toBe(1);
});

test('multipart web upload uses the Firebase header and preserves photo fields', async ({
  page,
}) => {
  await fixtureLogin(page, 'tenant');
  await expect(
    page.getByText('No assigned inspections yet', { exact: true }),
  ).toBeVisible();
  await page.evaluate(() => {
    const policy = document.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content =
      "connect-src 'self' blob: https://leaseguard-api-dyrb.onrender.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com";
    document.head.append(policy);
  });
  let uploaded = false;
  await page.route(
    '**/api/maintenance/synthetic-draft/photos/',
    async route => {
      const r = route.request();
      expect(r.headers().authorization).toMatch(/^Bearer /);
      expect(r.headers().cookie).toBeUndefined();
      expect(r.headers()['content-type']).toMatch(
        /^multipart\/form-data; boundary=/,
      );
      const body = r.postDataBuffer()!.toString('latin1');
      expect(body).toContain('name="photo"');
      expect(body).toContain('name="revision"');
      uploaded = true;
      await route.fulfill({
        json: {
          request: {
            id: 'synthetic-draft',
            photos: [{ id: 'saved', state: 'ready' }],
          },
        },
      });
    },
  );
  const modulePath =
    '/@fs' + process.cwd() + '/src/services/privatePhotoUpload.web.ts';
  const saved = await page.evaluate(async url => {
    const { privatePhotoUpload } = await import(url);
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 24;
    return privatePhotoUpload(
      '/maintenance/synthetic-draft/photos/',
      {
        uri: canvas.toDataURL('image/jpeg'),
        type: 'image/jpeg',
        fileName: 'synthetic.jpg',
      },
      { revision: '0' },
      'request',
      () => {},
    );
  }, modulePath);
  expect(uploaded).toBe(true);
  expect(saved).toMatchObject({
    id: 'synthetic-draft',
    photos: [{ state: 'ready' }],
  });
});

// These cases use synthetic intercepted responses only; include visible state on
// failure so CI regressions can be diagnosed without retries or hidden failures.
test.afterEach(async ({ page }, info) => {
  if (info.status === 'passed') expect(pageErrors.get(page) || []).toEqual([]);
  if (info.status !== info.expectedStatus) {
    console.log(
      'Synthetic browser failure:',
      JSON.stringify({
        path: new URL(page.url()).pathname,
        visible: (
          await page
            .locator('body')
            .innerText()
            .catch(() => 'Unavailable')
        ).slice(0, 1600),
      }),
    );
  }
});

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', error => {
    errors.push(error.message);
    console.log('Synthetic page error:', error.message);
  });
});

test('guided camera review stays onscreen and saves the accepted photo', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Deterministic synthetic camera is Chromium-only.',
  );
  await page.setViewportSize({ width: 390, height: 900 });
  await fixtureLogin(page, 'tenant');
  await expect(
    page.getByRole('tab', { name: 'Settings', exact: true }),
  ).toBeVisible();
  const record = {
    ...guidedFixture,
    baseline_available: true,
    baseline_photos: [
      { id: 'baseline', step_id: 'step-0', slot: 0, state: 'ready' },
    ],
  };
  const api = '**/api/guided-inspections/' + record.id + '/';
  await page.route(api, route =>
    route.fulfill({ json: { inspection: record } }),
  );
  await page.route(api + 'photos/baseline/**', route =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/1ioAAAAASUVORK5CYII=',
        'base64',
      ),
    }),
  );
  let saved = false;
  await page.route(api + 'photos/', async route => {
    if (route.request().method() === 'POST') saved = true;
    await route.fulfill({
      json: {
        inspection: {
          ...record,
          progress: 1,
          revision: 1,
          photos: [{ id: 'photo', step_id: 'step-0', slot: 0, state: 'ready' }],
        },
      },
    });
  });
  await page.goto('/tenant/inspection/' + record.id);
  await page
    .getByRole('button', { name: 'Capture photo', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Take inspection photo' })
    .getByRole('button', { name: 'Capture photo', exact: true })
    .click();
  await page.getByRole('button', { name: 'Use photo', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Review photo', exact: true }),
  ).toBeInViewport();
  await page
    .getByRole('button', { name: 'Use this photo', exact: true })
    .click();
  await expect(
    page.getByText('1 of 5 photos securely saved', { exact: false }),
  ).toBeVisible();
  expect(saved).toBe(true);
});

test('multiple maintenance photos remain reviewable after an upload failure and retry', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtureLogin(page, 'tenant');
  await expect(
    page.getByRole('tab', { name: 'Settings', exact: true }),
  ).toBeVisible();
  let attempts = 0;
  const draft = {
    id: 'multi-draft',
    unit_id: 'unit',
    property: 'Synthetic property',
    unit: '1',
    area: 'Kitchen',
    description: 'Synthetic issue',
    urgency: 'normal',
    status: 'draft',
    photos: [] as object[],
    history: [],
  };
  await page.route('**/api/auth/csrf/', route =>
    route.fulfill({ json: { csrfToken: 'synthetic-csrf' } }),
  );
  await page.route('**/api/maintenance/**', async route => {
    const r = route.request(),
      path = new URL(r.url()).pathname;
    if (path.endsWith('/units/'))
      return route.fulfill({
        json: {
          units: [{ id: 'unit', label: '1', property: 'Synthetic property' }],
        },
      });
    if (path === '/api/maintenance/' && r.method() === 'GET')
      return route.fulfill({ json: { requests: [], next: null } });
    if (path.endsWith('/photos/') && r.method() === 'POST') {
      attempts++;
      if (attempts === 1)
        return route.fulfill({
          status: 503,
          json: { detail: 'Synthetic upload interrupted. Retry.' },
        });
      draft.photos.push({
        id: 'photo-' + attempts,
        state: 'ready',
        available: true,
      });
    }
    if (/\/photos\/photo-/.test(path))
      return route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/1ioAAAAASUVORK5CYII=',
          'base64',
        ),
      });
    return route.fulfill({ json: { request: draft } });
  });
  await page.goto('/tenant/maintenance/new');
  await page.getByLabel('Area', { exact: true }).fill('Kitchen');
  await page.getByLabel('Description', { exact: true }).fill('Synthetic issue');
  await page.getByRole('button', { name: 'Add photos', exact: true }).click();
  await page
    .getByRole('button', { name: 'Choose from Library', exact: true })
    .click();
  const jpeg = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 48;
      canvas.getContext('2d')!.fillRect(0, 0, 64, 48);
      return canvas.toDataURL('image/jpeg').split(',')[1];
    }),
    'base64',
  );
  const screenshot = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 390;
      canvas.height = 844;
      canvas.getContext('2d')!.fillRect(0, 0, 390, 844);
      return canvas.toDataURL('image/png').split(',')[1];
    }),
    'base64',
  );
  await page
    .getByLabel('Select JPEG or PNG photos', { exact: true })
    .setInputFiles([
      { name: 'one.jpg', mimeType: 'image/jpeg', buffer: jpeg },
      {
        name: 'screenshot.png',
        mimeType: 'application/octet-stream',
        buffer: screenshot,
      },
    ]);
  await expect(
    page.getByRole('heading', { name: 'Review photo', exact: true }),
  ).toBeInViewport();
  await page.getByRole('button', { name: 'Accept photo', exact: true }).click();
  await expect(
    page.getByText('Synthetic upload interrupted. Retry.', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Retry accepted photo', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Review photo', exact: true }),
  ).toBeInViewport();
  await page.getByRole('button', { name: 'Accept photo', exact: true }).click();
  await expect(
    page.getByText('2 of 20 photos saved • minimum 5', { exact: true }),
  ).toBeVisible();
  expect(attempts).toBe(3);
});
