import { test, expect, type Page } from '@playwright/test';
import { guidedFixture } from '../../testFixtures/guided';
const pageErrors = new WeakMap<Page, string[]>();

async function photoJpeg(page: Page, width: number, height: number) {
  const data = await page.evaluate(([imageWidth, imageHeight]) => {
    const canvas = document.createElement('canvas');
    canvas.width = imageWidth;
    canvas.height = imageHeight;
    canvas.getContext('2d')!.fillRect(0, 0, imageWidth, imageHeight);
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }, [width, height]);
  return Buffer.from(data, 'base64');
}

function jpegDimensions(bytes: Buffer) {
  expect(bytes.subarray(0, 2).toString('hex')).toBe('ffd8');
  for (let offset = 2; offset + 9 < bytes.length;) {
    const marker = bytes[offset + 1];
    if (marker === 0xc0 || marker === 0xc2)
      return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  throw new Error('The uploaded JPEG has no frame header.');
}

async function useFixtureCamera(page: Page, browserName: string) {
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['camera']);
    return;
  }
  await page.evaluate(simulatePlayback => {
    const frames = new WeakMap<MediaStream, HTMLCanvasElement>();
    const getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 240;
      const drawing = canvas.getContext('2d')!;
      drawing.fillStyle = '#538f82';
      drawing.fillRect(0, 0, canvas.width, canvas.height);
      const stream = simulatePlayback
        ? new MediaStream()
        : canvas.captureStream(24);
      frames.set(stream, canvas);
      return stream;
    };
    Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
      configurable: true,
      value: getUserMedia,
    });
    // Linux WebKit's headless media pipeline can refuse to play a synthetic stream.
    // Supply the fixture frame at the video boundary and keep canvas encoding real.
    if (!simulatePlayback) return;
    const play = HTMLVideoElement.prototype.play;
    HTMLVideoElement.prototype.play = function () {
      const frame =
        this.srcObject instanceof MediaStream && frames.get(this.srcObject);
      if (!frame) return play.call(this);
      Object.defineProperties(this, {
        videoWidth: { configurable: true, value: frame.width },
        videoHeight: { configurable: true, value: frame.height },
      });
      return Promise.resolve();
    };
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (
      source: CanvasImageSource,
      ...args: number[]
    ) {
      const frame =
        source instanceof HTMLVideoElement &&
        source.srcObject instanceof MediaStream &&
        frames.get(source.srcObject);
      Reflect.apply(drawImage, this, [frame || source, ...args]);
    };
  }, browserName === 'webkit' && process.platform === 'linux');
}
async function fixtureLogin(
  page: Page,
  role: 'landlord' | 'tenant',
  desktop = false,
  needsConsent = false,
) {
  if (!desktop) await page.setViewportSize({ width: 704, height: 900 });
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
  let consented = !needsConsent;
  await page.route(
    '**/api/**',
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
      else if (path === '/api/housing/consent/') {
        expect(r.method()).toBe('POST');
        consented = true;
        data = { consented };
      } else if (path === '/api/landlord/state/')
        data = { consented, properties: [], activity: [] };
      else if (path === '/api/tenant/state/')
        data = {
          consented,
          welcomed: true,
          baselineReviewed: false,
          movePhotos: {},
          unit: null,
          details: null,
          pendingInvite: null,
        };
      else if (path.includes('notifications'))
        data = { notifications: [], next: null, unread_count: 0 };
      else if (path.includes('/guided-inspections/'))
        data = { inspections: [], next: null };
      else if (path === '/api/housing/documents/')
        data = { documents: [], next: null };
      else if (path.includes('maintenance'))
        data = { requests: [], next: null, units: [] };
      await route.fulfill({ json: data });
    },
  );
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page
    .getByLabel('Password', { exact: true })
    .fill('synthetic-fixture-only');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  // The workspace shell renders before Home finishes its mocked API requests.
  // Wait for the loaded content before a test navigates away from the page.
  if (!needsConsent) await expect(page).toHaveURL(new RegExp(`/${role}/?$`));
  if (desktop && !needsConsent) {
    if (role === 'landlord') {
      await expect(
        page.getByRole('link', { name: /Open maintenance/ }),
      ).toBeVisible();
    } else {
      await expect(page.getByText('No documents have been shared.')).toBeVisible();
    }
  }
  return requests;
}
test('shared forms, validation, browser history and protected URLs', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/tenant/inspection/unknown');
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(
    page.getByText('Enter your email address.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/register/);
  await expect(page.getByLabel('Full name', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
  await page.goForward();
  await expect(page.getByLabel('Full name', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Full name', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
test('existing login design fits six mobile/tablet/desktop widths', async ({
  page,
}, info) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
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

test('web sign-in links to the Firebase password reset form without putting the email in the URL', async ({ page }) => {
  let resetRequests = 0;
  const email = 'reset-fixture@example.invalid';
  await page.route('https://identitytoolkit.googleapis.com/**', async route => {
    expect(new URL(route.request().url()).pathname).toContain(':sendOobCode');
    expect(route.request().postDataJSON()).toMatchObject({ requestType: 'PASSWORD_RESET', email });
    resetRequests++;
    await route.fulfill({ json: { email } });
  });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Create account' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Register', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Joining an invited unit?' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /legacy leaseguard password/i })).toHaveCount(0);
  await page.getByLabel('Email', { exact: true }).fill(email);
  const resetLink = page.getByRole('link', { name: 'Forgot password?' });
  await expect(resetLink).toHaveAttribute('href', '/reset');
  await resetLink.click();
  await expect(page).toHaveURL('/reset');
  await expect(page.getByRole('heading', { name: 'Reset password' })).toBeVisible();
  await expect(page.getByLabel('Email address')).toHaveValue(email);
  await page.getByRole('button', { name: 'Send reset email' }).click();
  await expect(page).toHaveURL('/reset/sent');
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  expect(resetRequests).toBe(1);
  await page.getByRole('button', { name: 'Return to sign in' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

for (const [width, surface, theme] of [
  [375, 'mobile', 'original'],
  [375, 'mobile', 'dark'],
  [430, 'mobile', 'website'],
  [1440, 'desktop', 'original'],
  [1440, 'desktop', 'dark'],
] as const) {
  test(`${surface} ${theme} sign-in scrolls with the document at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 430 });
    await page.addInitScript(({ target, preference }) => {
      localStorage.setItem(`leaseguard.${target}Theme`, preference);
    }, { target: surface, preference: theme });
    await page.goto('/');
    const privacy = page.getByRole('link', { name: 'Privacy policy' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Forgot password/i })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Create account', exact: true })).toBeVisible();
    await privacy.scrollIntoViewIfNeeded();
    await expect(privacy).toBeInViewport();
    expect(await privacy.evaluate(element => {
      for (let parent = element.parentElement; parent && parent !== document.body;
        parent = parent.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY) &&
          parent.scrollHeight > parent.clientHeight + 1) return false;
      }
      return window.scrollY > 0;
    })).toBe(true);
    await expect(page.locator('.pwa-install')).toHaveCSS('position', 'static');
    if (info.project.name === 'chromium')
      await page.screenshot({ path: `test-results/login-short-${width}-${theme}.png`, fullPage: true });
    await privacy.click();
    await expect(page).toHaveURL('/privacy-policy');
  });
}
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
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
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
test('desktop landlord navigation and property address fields', async ({
  page,
}, info) => {
  await fixtureLogin(page, 'landlord', true);
  const nav = page.getByRole('navigation', { name: 'Workspace' });
  await expect(
    nav.getByRole('link', { name: 'Home', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Needs your attention' }),
  ).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Help & Support' })).toHaveCount(
    0,
  );
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: 'test-results/desktop-landlord-home.png',
      fullPage: true,
    });
  await page.getByRole('link', { name: 'Add property' }).click();
  await expect(page.getByLabel('State', { exact: true })).toBeVisible();
  await expect(page.getByLabel('ZIP code', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Create property' }),
  ).toBeEnabled();
  await nav.getByRole('link', { name: 'AI review' }).click();
  await expect(page.getByRole('heading', { name: 'AI review' })).toBeVisible();
  await expect(page.getByText('No matching inspections.')).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole('heading', { name: 'Add property' }),
  ).toBeVisible();
});

test('desktop tenant sees their own workspace and private document empty state', async ({
  page,
}, info) => {
  await fixtureLogin(page, 'tenant', true);
  const nav = page.getByRole('navigation', { name: 'Workspace' });
  await expect(nav.getByRole('link', { name: 'My unit' })).toBeVisible();
  await expect(
    nav.getByRole('link', { name: 'Tenants', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'No assigned inspections yet' }),
  ).toBeVisible();
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: 'test-results/desktop-tenant-home.png',
      fullPage: true,
    });
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      )
      .toBe(true);
  }
  await nav.getByRole('link', { name: 'Documents' }).click();
  await expect(page.getByRole('heading', { name: 'Documents' })).toBeVisible();
  await expect(
    page.getByText('No shared documents are available.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Upload document' }),
  ).toHaveCount(0);
  await page.goto('/landlord/tenants');
  await expect(
    page.getByRole('heading', { name: 'Home', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Tenant directory' }),
  ).toHaveCount(0);
});

function onePagePdf() {
  const paint = '0.05 0.46 0.43 rg 10 10 100 55 re f';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 120 80] /Resources << >> /Contents 4 0 R >>',
    `<< /Length ${paint.length} >>\nstream\n${paint}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, '0');
  });
  const xref = pdf.length;
  pdf +=
    'xref\n0 5\n0000000000 65535 f \n' +
    offsets.map(offset => `${offset} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

test('desktop AI review records each decision and opens the finalized report', async ({
  page,
}) => {
  await fixtureLogin(page, 'landlord', true);
  await expect(
    page.getByRole('heading', { name: 'Home', exact: true }),
  ).toBeVisible();
  const jpeg = await photoJpeg(page, 32, 24);
  const photo = {
    id: 'photo-current',
    step_id: guidedFixture.steps[0].id,
    slot: 0,
    state: 'ready',
  };
  const before = { ...photo, id: 'photo-baseline' };
  let inspection = {
    ...guidedFixture,
    status: 'submitted',
    photos: [photo],
    baseline_photos: [before],
    progress: 1,
    baseline_available: true,
    has_report: false,
    comparisons: [
      {
        id: 'comparison-1',
        photo_id: photo.id,
        status: 'completed',
        decision: null as string | null,
        finding_decisions: [null, null] as (string | null)[],
        baseline_photo_id: before.id,
        current_photo_id: photo.id,
        result: {
          summary: 'Compare the photographed surface.',
          classification: 'damage',
          severity: 'medium',
          confidence: 'medium',
          findings: [
            { description: 'Possible wall mark' },
            { description: 'Possible surface change' },
          ],
        },
      },
    ],
  };
  await page.route(
    new RegExp('/api/guided-inspections/' + inspection.id + '/(?:.*)?$'),
    async route => {
      if (route.request().url().includes('/photos/')) {
        expect(route.request().headers().authorization).toMatch(/^Bearer /);
        return route.fulfill({
          contentType: 'image/jpeg',
          body: jpeg,
        });
      }
      if (route.request().method() === 'POST') {
        const values = route.request().postDataJSON();
        expect(values.revision).toBe(inspection.revision);
        if (route.request().url().endsWith('/decision/')) {
          inspection.comparisons[0].finding_decisions[values.finding_index] =
            values.decision;
        } else {
          expect(inspection.comparisons[0].finding_decisions).toEqual([
            'confirmed',
            'dismissed',
          ]);
          expect(values.observations).toBe('Synthetic review note');
          expect(values.shared_notes).toBe('Shared feedback');
          inspection = { ...inspection, status: 'reviewed', has_report: true };
        }
        inspection.revision += 1;
      }
      return route.fulfill({ json: { inspection } });
    },
  );
  await page.goto('/landlord/review/' + inspection.id);
  await expect(page.getByRole('img', { name: 'Move-in baseline', exact: true }))
    .toHaveJSProperty('naturalWidth', 32);
  await expect(page.getByRole('img', { name: 'Latest inspection', exact: true }))
    .toHaveJSProperty('naturalWidth', 32);
  await expect(page.getByText('Photo unavailable')).toHaveCount(0);
  const finalize = page.getByRole('button', {
    name: 'Finalize inspection',
    exact: true,
  });
  await expect(finalize).toBeDisabled();
  await page
    .getByRole('button', { name: 'Confirm finding', exact: true })
    .click();
  await expect(page.getByText('Decision saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page
    .getByRole('button', { name: 'Dismiss finding', exact: true })
    .click();
  await expect(finalize).toBeEnabled();
  await page.getByLabel('Private review notes').fill('Synthetic review note');
  await page.getByLabel('Notes shared with tenant').fill('Shared feedback');
  await finalize.click();
  await page.getByRole('button', { name: 'Finalize and save report' }).click();
  await expect(
    page.getByRole('heading', { name: 'Finalized inspection' }),
  ).toBeVisible();
  await expect(page.getByText('Possible wall mark')).toBeVisible();
  await expect(page.getByText('Possible surface change')).toHaveCount(0);
  await page.route(
    '**/api/housing/documents/' + inspection.id + '/',
    async route => {
      expect(route.request().headers().authorization).toMatch(/^Bearer /);
      await route.fulfill({
        contentType: 'application/pdf',
        body: onePagePdf(),
      });
    },
  );
  await page.getByRole('button', { name: 'Preview PDF', exact: true }).click();
  await expect(
    page.getByRole('img', { name: 'PDF page 1', exact: false }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Close preview', exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'PDF preview' })).toHaveCount(
    0,
  );
});

test('private comparison photos follow the active area under the blob image policy', async ({ page }) => {
  await fixtureLogin(page, 'landlord', true);
  const firstJpeg = await photoJpeg(page, 24, 16);
  const secondJpeg = await photoJpeg(page, 56, 40);
  const steps = guidedFixture.steps.slice(0, 2);
  const photo = (id: string, stepId: string) => ({
    id, step_id: stepId, slot: 0, state: 'ready',
  });
  const record = {
    ...guidedFixture, steps, status: 'submitted', baseline_available: true,
    photos: steps.map((step, index) => photo(`current-${index}`, step.id)),
    baseline_photos: steps.map((step, index) => photo(`baseline-${index}`, step.id)),
  };
  const reviewPath = '/landlord/review/' + record.id;
  await page.route('**' + reviewPath, async route => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': "img-src 'self' blob: data:" },
    });
  });
  const api = '**/api/guided-inspections/' + record.id + '/';
  await page.route(api, route => route.fulfill({ json: { inspection: record } }));
  let releaseFirst!: () => void;
  const firstArea = new Promise<void>(resolve => { releaseFirst = resolve; });
  let firstRequests = 0;
  await page.route(api + 'photos/**', async route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    const first = new URL(route.request().url()).pathname.endsWith('-0/');
    if (first) {
      firstRequests++;
      await firstArea;
    }
    await route.fulfill({ contentType: 'image/jpeg', body: first ? firstJpeg : secondJpeg });
  });
  await page.goto(reviewPath);
  await expect.poll(() => firstRequests).toBe(2);
  await expect(page.getByRole('progressbar', { name: 'Loading Move-in baseline' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Move-in baseline', exact: true })).toHaveCount(0);
  const rail = page.getByRole('navigation', { name: 'Inspection areas' });
  await rail.getByRole('button', { name: /Room 2/ }).click();
  const baseline = page.getByRole('img', { name: 'Move-in baseline', exact: true });
  const current = page.getByRole('img', { name: 'Latest inspection', exact: true });
  await expect(baseline).toHaveJSProperty('naturalWidth', 56);
  await expect(current).toHaveJSProperty('naturalWidth', 56);
  expect(await baseline.getAttribute('src')).toMatch(/^blob:/);
  await rail.getByRole('button', { name: /Room 1/ }).click();
  await expect.poll(() => firstRequests).toBe(4);
  await expect(baseline).toHaveCount(0);
  await rail.getByRole('button', { name: /Room 2/ }).click();
  releaseFirst();
  await expect(baseline).toHaveJSProperty('naturalWidth', 56);
  await expect(current).toHaveJSProperty('naturalWidth', 56);
  await expect(page.getByText('Photo unavailable')).toHaveCount(0);
});

test('camera denial is visible; camera-only capture has no file chooser', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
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
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
  const result = await page.evaluate(async modulePath => {
    const { photoAssetFromFile } = await import(modulePath);
    const messages = [];
    for (const file of [
      new File(['invalid'], 'unsupported.jpg', { type: 'image/jpeg' }),
      new File([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)], 'corrupt.jpg', { type: 'image/jpeg' }),
      new File([new Uint8Array(32 * 1024 * 1024 + 1)], 'oversized.jpg', { type: 'image/jpeg' }),
    ]) {
      try {
        await photoAssetFromFile(file);
        messages.push('unexpected');
      } catch (e) {
        messages.push((e as Error).message);
      }
    }
    return messages;
  }, '/@fs' + process.cwd() + '/src/services/photoCompression.web.ts');
  expect(result).toEqual([
    expect.stringContaining('Use a JPEG, PNG'),
    expect.stringContaining('could not be decoded'),
    expect.stringContaining('32 MB'),
  ]);
});
test('synthetic webcam capture, retake and confirmation', async ({
  page,
  browserName,
}) => {
  await fixtureLogin(page, 'tenant');
  await page.route(`**/api/guided-inspections/${guidedFixture.id}/`, route =>
    route.fulfill({ json: { inspection: guidedFixture } }),
  );
  await page.goto(`/tenant/inspection/${guidedFixture.id}`);
  await useFixtureCamera(page, browserName);
  await page.getByRole('button', { name: 'Capture photo', exact: true }).click();
  const camera = page.getByRole('dialog', { name: 'Take inspection photo' });
  const capture = camera.getByRole('button', { name: 'Capture photo', exact: true });
  await capture.click();
  await expect(camera.getByAltText('Captured photo preview')).toBeVisible();
  await camera.getByRole('button', { name: 'Retake', exact: true }).click();
  await expect(camera.getByAltText('Captured photo preview')).toBeHidden();
  await capture.click();
  await camera.getByRole('button', { name: 'Use photo', exact: true }).click();
  await expect(camera).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Review photo', exact: true })).toBeVisible();
});

test('gallery selection resizes an EXIF-rotated photo before preview', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
  const jpeg = await photoJpeg(page, 2000, 1000);
  // A minimal EXIF APP1 segment with Orientation 6 (90 degrees clockwise).
  const orientation = Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010006000000000000', 'hex');
  await page.evaluate(async () => {
    const picker = await import('/imagePicker.ts');
    const button = document.createElement('button');
    button.textContent = 'Select synthetic photo';
    Object.assign(button.style, { position: 'fixed', top: '8px', left: '8px' });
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
    .getByLabel('Select photos', { exact: true })
    .setInputFiles({
      name: 'synthetic.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.concat([jpeg.subarray(0, 2), orientation, jpeg.subarray(2)]),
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
    width: 750,
    height: 1500,
  });
});

test('private baseline rejects a non-image response and renders the valid retry with bearer auth', async ({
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
        await route.fulfill({ contentType: 'image/jpeg', body: 'not an image' });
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
  await expect(image).toHaveJSProperty('naturalWidth', 32);
  await expect(page.getByText('Photo unavailable', { exact: true })).toHaveCount(0);
  const blobUrl = await image.getAttribute('src');
  expect(attempts).toBe(2);
  await page
    .getByRole('button', { name: 'Back to dashboard', exact: true })
    .click();
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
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
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible();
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

test('multipart web upload compresses large photos and preserves authenticated photo fields', async ({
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
      "connect-src 'self' blob: https://identitytoolkit.googleapis.com https://securetoken.googleapis.com";
    document.head.append(policy);
  });
  let uploaded = false;
  await page.route(
    '**/api/maintenance/synthetic-draft/photos/',
    async route => {
      const r = route.request();
      expect(r.headers().authorization).toMatch(/^Bearer /);
      expect((await r.allHeaders()).cookie).toBeUndefined();
      expect(r.headers()['x-csrftoken']).toBeUndefined();
      expect(r.headers()['content-type']).toMatch(
        /^multipart\/form-data; boundary=/,
      );
      const form = await new Response(new Uint8Array(r.postDataBuffer()!), {
        headers: { 'content-type': r.headers()['content-type'] },
      }).formData();
      const photo = form.get('photo') as File;
      expect(photo.type).toBe('image/jpeg');
      expect(form.get('revision')).toBe('0');
      expect(form.get('rotation')).toBe('90');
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
    const originalFetch = window.fetch;
    let credentials: RequestCredentials | undefined;
    let photoBytes: number[] = [];
    window.fetch = async (input, options) => {
      if (String(input).endsWith('/maintenance/synthetic-draft/photos/')) {
        credentials = options?.credentials;
        // WebKit's request interception omits file bytes from its reported multipart body.
        const photo = (options?.body as FormData).get('photo') as File;
        photoBytes = Array.from(new Uint8Array(await photo.arrayBuffer()));
      }
      return originalFetch(input, options);
    };
    try {
      const { privatePhotoUpload } = await import(url);
      const canvas = document.createElement('canvas');
      canvas.width = 2400;
      canvas.height = 1800;
      const result = await privatePhotoUpload(
        '/maintenance/synthetic-draft/photos/',
        {
          uri: canvas.toDataURL('image/jpeg'),
          type: 'image/jpeg',
          fileName: 'synthetic.jpg',
          rotation: 90,
        },
        { revision: '0' },
        'request',
        () => {},
      );
      return { credentials, result, photoBytes };
    } finally {
      window.fetch = originalFetch;
    }
  }, modulePath);
  expect(uploaded).toBe(true);
  expect(saved.credentials).toBe('omit');
  expect(saved.photoBytes.length).toBeLessThan(8 * 1024 * 1024);
  expect(jpegDimensions(Buffer.from(saved.photoBytes))).toEqual([1500, 1125]);
  expect(saved.result).toMatchObject({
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
  await page.route('https://maps.googleapis.com/**', route => route.abort());
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', error => {
    errors.push(error.message);
    console.log('Synthetic page error:', error.message);
  });
});

for (const desktop of [false, true]) {
  test(`${
    desktop ? 'desktop' : 'compact'
  } guided camera review saves the accepted photo`, async ({
    page,
    browserName,
  }) => {
    await fixtureLogin(page, 'tenant', desktop);
    if (desktop)
      await expect(
        page.getByRole('navigation', { name: 'Workspace' }),
      ).toBeVisible();
    else
      await expect(
        page.getByRole('tab', { name: 'Settings', exact: true }),
      ).toBeVisible();
    let record = {
      ...guidedFixture,
      required: desktop ? 1 : guidedFixture.required,
      steps: desktop ? guidedFixture.steps.slice(0, 1) : guidedFixture.steps,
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
      if (route.request().method() === 'POST') {
        expect(route.request().postData()).toMatch(/name="rotation"\r\n\r\n90\r\n/);
        saved = true;
      }
      record = {
        ...record,
        progress: 1,
        revision: 1,
        photos: [{ id: 'photo', step_id: 'step-0', slot: 0, state: 'ready' }],
      };
      await route.fulfill({ json: { inspection: record } });
    });
    await page.route(api + 'submit/', async route => {
      expect(route.request().postDataJSON()).toEqual({ revision: 1 });
      record = { ...record, status: 'submitted', revision: 2 };
      await route.fulfill({ json: { inspection: record } });
    });
    await page.goto('/tenant/inspection/' + record.id);
    await useFixtureCamera(page, browserName);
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
    await page.getByRole('button', { name: 'Rotate photo 90°' }).click();
    await page
      .getByRole('button', { name: 'Use this photo', exact: true })
      .click();
    await expect(
      page.getByText(
        desktop ? '1 of 1 photos saved' : '1 of 5 photos securely saved',
        { exact: false },
      ),
    ).toBeVisible();
    expect(saved).toBe(true);
    if (desktop) {
      await expect(
        page.getByRole('heading', { name: 'Review your photos' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Submit inspection' }).click();
      await page
        .getByRole('dialog', { name: 'Submit inspection?' })
        .getByRole('button', { name: 'Submit inspection' })
        .click();
      await expect(
        page.getByRole('heading', { name: 'Inspection submitted' }),
      ).toBeVisible();
    }
  });
}

for (const desktop of [false, true]) {
  test(`${desktop ? 'desktop' : 'compact'} tenant can confirm discarding a move-in draft`, async ({ page }) => {
    await fixtureLogin(page, 'tenant', desktop);
    let record = {
      ...guidedFixture,
      inspection_type: 'move-in',
      status: 'draft',
      progress: 1,
      revision: 2,
    };
    const api = `**/api/guided-inspections/${record.id}/`;
    await page.route(api, route => route.fulfill({ json: { inspection: record } }));
    let discarded = false;
    await page.route(api + 'discard-draft/', route => {
      expect(route.request().postDataJSON()).toEqual({ revision: 2 });
      discarded = true;
      record = { ...record, status: 'assigned', progress: 0, photos: [], revision: 3 };
      return route.fulfill({ json: { inspection: record } });
    });

    await page.goto(`/tenant/inspection/${record.id}`);
    const discard = page.getByRole('button', { name: 'Discard Draft', exact: true });
    const confirmation = desktop
      ? page.getByRole('dialog', { name: 'Discard move-in draft?' })
      : page;
    await discard.click();
    await confirmation
      .getByRole('button', { name: desktop ? 'Cancel' : 'Keep Draft', exact: true })
      .click();
    expect(discarded).toBe(false);
    await discard.click();
    await confirmation.getByRole('button', { name: 'Discard Draft', exact: true }).click();
    await expect(
      page.getByText(desktop ? '0 of 5 photos saved' : '0 of 5 photos securely saved'),
    ).toBeVisible();
    expect(discarded).toBe(true);
    await expect(discard).toHaveCount(0);
  });
}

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
    .getByLabel('Select photos', { exact: true })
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
    page.getByText('2 of 20 photos saved • optional', { exact: true }),
  ).toBeVisible();
  expect(attempts).toBe(3);
});

test('desktop settings keeps private role details and support links available', async ({
  page,
}) => {
  await fixtureLogin(page, 'landlord', true);
  await page
    .getByRole('navigation', { name: 'Account' })
    .getByRole('link', { name: 'Settings' })
    .click();
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue(
    'landlord@example.invalid',
  );
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('link', { name: 'Help & support' })
    .click();
  await page.getByText('Where are my account details?').click();
  await expect(
    page.getByRole('link', { name: 'Email support' }),
  ).toHaveAttribute('href', /^mailto:/);
  await expect(page.getByText('Change theme')).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('link', { name: 'Notifications' })
    .click();
  await expect(page.getByRole('switch')).toHaveCount(0);
  const openNotifications = page.getByRole('link', { name: 'Open notifications' });
  await expect(openNotifications).toHaveAttribute('href', '/landlord/notifications');
  await openNotifications.click();
  await expect(page).toHaveURL(/landlord\/notifications$/);
  await page.goBack();
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('link', { name: 'Privacy & security' })
    .click();
  await page.getByRole('link', { name: 'Read privacy policy' }).click();
  await expect(
    page.getByRole('heading', { name: 'Privacy policy', exact: true }),
  ).toBeVisible();
});

test('website consent gates dashboard access until acknowledgment is saved', async ({
  page,
}) => {
  await fixtureLogin(page, 'tenant', true, true);
  await expect(
    page.getByRole('heading', { name: 'Consent and privacy' }),
  ).toBeVisible();
  const accept = page.getByRole('button', { name: 'Accept and continue' });
  await expect(accept).toBeDisabled();
  await page.getByText('Evidence and access', { exact: true }).click();
  await expect(page.getByText(/are stored privately/)).toBeVisible();
  await page
    .getByRole('checkbox', {
      name: 'I have read the Privacy Policy.',
    })
    .check();
  await accept.click();
  await expect(
    page.getByRole('navigation', { name: 'Workspace' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Home', exact: true }),
  ).toBeVisible();
});

test('property list, confirmed address selection and legacy map recovery', async ({
  page,
}, info) => {
  await fixtureLogin(page, 'landlord');
  await expect(
    page.getByRole('button', { name: '+ Add property', exact: true }),
  ).toBeVisible();
  await page.route('**/api/landlord/state/', r =>
    r.fulfill({
      json: {
        consented: true,
        activity: [],
        properties: [
          {
            id: 'one',
            street: 'Legacy rental',
            city: 'Test City',
            units: [
              {
                id: 'a',
                name: '1A',
                bedrooms: '2',
                bathrooms: '1',
                revision: 0,
                areas: [],
              },
            ],
          },
        ],
      },
    }),
  );
  await page.goto('/landlord');
  await page.getByRole('button', { name: 'View all properties' }).click();
  await expect(
    page.getByRole('button', { name: 'Get directions' }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme-surface', 'mobile');
  await page.getByRole('button', { name: 'Map view' }).click();
  await expect(
    page.getByText(/Choose an address suggestion in Edit property/),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Edit property', exact: true })
    .click();
  await page.route('**/api/landlord/maps/suggestions/', r =>
    r.fulfill({
      json: {
        suggestions: [
          {
            placeId: 'fixture-id',
            text: { text: 'Fixture Street, Test City' },
          },
        ],
      },
    }),
  );
  await page.route('**/api/landlord/maps/address/', r =>
    r.fulfill({
      json: {
        street: 'Fixture Street',
        city: 'Test City',
        state: 'NY',
        postalCode: '10001',
        placeId: 'fixture-id',
        attributions: [],
      },
    }),
  );
  await page.getByLabel('Street address', { exact: true }).fill('Fixture');
  await page.getByRole('button', { name: 'Fixture Street, Test City' }).click();
  await expect(page.getByLabel('ZIP code', { exact: true })).toHaveValue(
    '10001',
  );
  await page.route('**/api/landlord/properties/one/', async r => {
    expect(r.request().postDataJSON()).toMatchObject({
      street: 'Fixture Street',
      placeId: 'fixture-id',
      postal_code: '10001',
    });
    await r.fulfill({ json: {} });
  });
  await page.getByRole('button', { name: 'Save property' }).click();
  await expect(page.getByRole('button', { name: 'List view' })).toBeVisible();
  if (info.project.name === 'chromium')
    await page.screenshot({ path: 'test-results/maps-mobile-properties.png' });
});

test('desktop maintenance details and nearby search use the open request', async ({
  page,
}, info) => {
  await fixtureLogin(page, 'landlord', true);
  await expect(
    page.getByRole('navigation', { name: 'Workspace' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recent activity' })).toHaveCount(0);
  const id = 'b'.repeat(32);
  await page.route('**/api/maintenance/' + id + '/', r =>
    r.fulfill({
      json: {
        request: {
          id,
          unit_id: 'unit',
          unit: '1A',
          property: 'Rental',
          area: 'Sink',
          description: 'Leaking pipe',
          status: 'submitted',
          urgency: 'normal',
          photos: [],
          history: [
            {
              status: 'submitted',
              at: '2026-10-01T12:00:00Z',
              actor: 'tenant-id',
              actor_name: 'Test resident',
            },
          ],
        },
      },
    }),
  );
  await page.goto('/landlord/maintenance/' + id);
  await expect(page.getByText('Leaking pipe')).toBeVisible();
  await expect(page.getByText('Submitted', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Activity', exact: true })).toHaveCount(0);
  await expect(page.getByText('Test resident')).toHaveCount(0);
  if (info.project.name === 'chromium')
    await page.screenshot({ path: 'test-results/cleanup-desktop-maintenance.png' });
  await page
    .getByRole('button', { name: 'Find professionals', exact: true })
    .click();
  await page.getByRole('button', { name: 'Plumbers ▾' }).click();
  await page.getByRole('button', { name: 'Electricians', exact: true }).click();
  await page.getByRole('button', { name: '10 mi ▾' }).click();
  await page.getByRole('button', { name: '25 mi', exact: true }).click();
  await page.route(
    '**/api/landlord/maintenance/' + id + '/professionals/',
    async r => {
      expect(r.request().postDataJSON()).toEqual({
        category: 'Electricians',
        radius: 25,
      });
      await r.fulfill({
        json: {
          location: { latitude: 40, longitude: -73 },
          street: 'Rental',
          places: [],
        },
      });
    },
  );
  await page.route('https://maps.googleapis.com/**', r => r.abort());
  await page.getByRole('button', { name: 'Search nearby' }).click();
  await expect(
    page.getByText('No businesses found in this radius.'),
  ).toBeVisible();
  await expect(page.getByText('Google Maps is unavailable.')).toBeVisible();
});

async function interceptMaps(page: Page) {
  await page.route('https://maps.googleapis.com/maps/api/js**', route =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
        class FixtureMap {
          constructor(host, options) { this.host = host; host.dataset.mapTheme = options.colorScheme; }
          setCenter(point) { this.host.dataset.center = point.lat; }
          setZoom() {}
          fitBounds() {}
        }
        class Marker {
          constructor(opts) {
            this.element = document.createElement('button');
            this.element.textContent = 'Marker ' + opts.title;
            opts.map.host.append(this.element);
          }
          addListener(_, fn) { this.element.onclick = fn; }
          setMap(value) { if (!value) this.element.remove(); }
        }
        class Circle {
          constructor(opts) { this.host = opts.map.host; this.host.dataset.radius = opts.radius; }
          getBounds() { return {}; }
          setMap(value) { if (!value) delete this.host.dataset.radius; }
        }
        window.google = { maps: { Map: FixtureMap, Marker, Circle,
          SymbolPath: { CIRCLE: 0 }, LatLngBounds: class { extend() {} }, event: { clearInstanceListeners() {} } } };
        window.leaseguardMapsReady();
      `,
    }),
  );
}

test('desktop search keeps property markers and list selection in sync', async ({
  page,
}, info) => {
  await fixtureLogin(page, 'landlord', true);
  await expect(
    page.getByRole('navigation', { name: 'Workspace' }),
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.route('**/api/landlord/state/', r =>
    r.fulfill({
      json: {
        consented: true,
        activity: [],
        properties: ['North', ...Array.from({ length: 10 }, (_, i) => 'Rental ' + i), 'South'].map((s, i) => ({
          id: s,
          street: s + ' rental',
          city: 'Test',
          placeId: s,
          location: { latitude: 40 + i, longitude: -73 },
          units: [],
        })),
      },
    }),
  );
  await interceptMaps(page);
  await page.goto('/landlord/properties');
  await page.getByRole('button', { name: 'Marker South rental' }).click();
  await expect(
    page.getByRole('button', { name: 'South rental', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.getByRole('region', { name: 'Property results' }).evaluate(panel => panel.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByLabel('Interactive Google map')).toBeInViewport();
  await page.getByRole('region', { name: 'Property results' }).evaluate(panel => { panel.scrollTop = 0; });
  await page.getByRole('button', { name: 'North rental', exact: true }).click();
  await expect(page.getByLabel('Interactive Google map')).toHaveAttribute(
    'data-center',
    '40',
  );
  await page.getByLabel('Search properties').fill('South');
  await expect(
    page.getByRole('button', { name: 'Marker North rental' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Get directions' }),
  ).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  await page.getByRole('navigation', { name: 'Account' }).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Dark' }).click();
  await page.waitForLoadState('networkidle');
  await page.goto('/landlord/properties');
  await expect(page.getByLabel('Interactive Google map')).toHaveAttribute(
    'data-map-theme',
    'DARK',
  );
  await page.getByRole('button', { name: 'Marker South rental' }).click();
  await expect(
    page.getByRole('button', { name: 'South rental', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  if (info.project.name === 'chromium')
    await page.screenshot({ path: 'test-results/maps-desktop-properties.png' });
});

for (const desktop of [false, true]) {
  test(`${
    desktop ? 'desktop' : 'compact'
  } professional selection synchronizes with the rental map`, async ({
    page,
  }) => {
    await fixtureLogin(page, 'landlord', desktop);
    await expect(
      page.getByRole('heading', {
        name: desktop ? 'Home' : /Good (morning|afternoon|evening)/,
      }),
    ).toBeVisible();
    const id = 'd'.repeat(32);
    await page.route('**/api/maintenance/' + id + '/', route =>
      route.fulfill({
        json: {
          request: {
            id,
            unit_id: 'unit',
            unit: '1A',
            property: 'Fixture rental',
            area: 'Kitchen',
            description: 'Fixture repair',
            status: 'submitted',
            urgency: 'normal',
            photos: [],
            history: [],
          },
        },
      }),
    );
    await page.route(
      '**/api/landlord/maintenance/' + id + '/professionals/',
      route => {
        expect(route.request().postDataJSON()).toEqual({
          category: 'Plumbers',
          radius: 10,
        });
        return route.fulfill({
          json: {
            street: 'Fixture rental',
            location: { latitude: 40, longitude: -73 },
            places: [
              {
                id: 'nearby-a',
                displayName: { text: 'Fixture Plumbing A' },
                location: { latitude: 40.01, longitude: -73 },
                miles: 0.7,
                regularOpeningHours: {
                  weekdayDescriptions: ['Monday: 8 AM to 6 PM'],
                },
              },
              ...Array.from({ length: desktop ? 12 : 0 }, (_, i) => ({
                id: 'extra-' + i,
                displayName: { text: 'Fixture extra ' + i },
                location: { latitude: 40.011, longitude: -73 },
                miles: 0.8,
              })),
              {
                id: 'nearby-b',
                displayName: { text: 'Fixture Plumbing B' },
                location: { latitude: 40.02, longitude: -73 },
                miles: 1.4,
              },
            ],
          },
        });
      },
    );
    await interceptMaps(page);
    await page.goto('/landlord/maintenance/' + id);
    await page
      .getByRole('button', {
        name: desktop ? 'Find professionals' : 'Find nearby professionals',
        exact: true,
      })
      .click();
    await page.getByRole('button', { name: 'Search nearby' }).click();
    const map = page.getByLabel('Interactive Google map');
    await expect(map).toHaveAttribute('data-radius', '16093.44');
    await expect(
      map.getByRole('button', { name: 'Marker Fixture rental' }),
    ).toBeVisible();
    await map
      .getByRole('button', { name: 'Marker Fixture Plumbing A' })
      .click();
    await expect(page.getByText('Monday: 8 AM to 6 PM')).toBeVisible();
    await page
      .getByRole('button', { name: 'Fixture Plumbing B', exact: true })
      .click();
    await expect(map).toHaveAttribute('data-center', '40.02');
    await expect(page.getByText('Monday: 8 AM to 6 PM')).toHaveCount(0);
    if (desktop) {
      const panel = page.locator('#professional-map-results');
      await panel.evaluate(el => { el.scrollTop = 0; });
      await map.getByRole('button', { name: 'Marker Fixture Plumbing B' }).click();
      await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(map).toBeInViewport();
    }
  });
}

test('desktop and mobile store independent available themes', async ({ page }, info) => {
  await fixtureLogin(page, 'landlord', true);
  await page.getByRole('navigation', { name: 'Account' }).getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('radio', { name: 'Website' })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  if (info.project.name === 'chromium') await page.screenshot({path: info.outputPath('desktop-dark.png')});
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');

  await page.setViewportSize({ width: 390, height: 844 });
  const themes = page.getByRole('button', { name: 'Change theme' });
  await expect(themes).toHaveCount(1);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByRole('switch')).toHaveCount(0);
  await themes.click();
  await expect(page.getByRole('radio', { name: 'Original' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await themes.click();
  await page.getByRole('radio', { name: 'Website' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'website');
  await expect(page.getByRole('radio')).toHaveCount(0);
  const tabs = page.getByRole('tablist').locator('..');
  await expect(tabs).toHaveCSS('background-color', 'rgb(13, 118, 110)');
  if (info.project.name === 'chromium') {
    await page.screenshot({ path: 'test-results/cleanup-compact-settings.png' });
    await themes.click();
    await page.screenshot({ path: 'test-results/cleanup-compact-theme-menu.png' });
  }
  await page.reload();
  await themes.click();
  await expect(page.getByRole('radio', { name: 'Website' })).toHaveAttribute('aria-checked', 'true');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
});

test('desktop profile saves the name and reloads the updated account', async ({ page }) => {
  await fixtureLogin(page, 'tenant', true);
  let name = 'Web Fixture';
  await page.route('**/api/auth/**', async route => {
    if (route.request().url().endsWith('/profile/')) {
      expect(route.request().postDataJSON()).toEqual({ name: 'Updated Tenant', userId: 'aaaaaaaaaaaaaaaaaaaaaaaa' });
      name = 'Updated Tenant';
    }
    await route.fulfill({ json: { user: { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', email: 'tenant@example.invalid', name, role: 'tenant' } } });
  });
  await page.getByRole('navigation', { name: 'Account' }).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('textbox', { name: 'Full name' }).fill('Updated Tenant');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Profile saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Full name' })).toHaveValue('Updated Tenant');
});

test('opening a notification persists read status and clears the badge', async ({ page }) => {
  await fixtureLogin(page, 'landlord', true);
  let read = false;
  await page.route('**/api/guided-inspections/notifications/**', async route => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ id: 'fixture-notification' });
      read = true;
    }
    await route.fulfill({ json: {
      unread_count: read ? 0 : 1,
      notifications: [{ id: 'fixture-notification', inspection_id: '', message: 'Fixture notification', read, created_at: '2026-12-01T12:00:00Z' }],
    } });
  });
  await page.getByRole('navigation', { name: 'Account' }).getByRole('link', { name: 'Notifications' }).click();
  await expect(page.getByLabel('1 unread')).toBeVisible();
  await page.getByRole('button', { name: /Fixture notification/ }).click();
  await expect(page.getByLabel('1 unread')).toHaveCount(0);
  await expect.poll(() => read).toBe(true);
  await page.reload();
  await expect(page.getByRole('button', { name: /Fixture notification/ })).toBeVisible();
  await expect(page.getByLabel('1 unread')).toHaveCount(0);
});

for (const role of ['landlord', 'tenant'] as const) {
  test(`desktop ${role} links and browser history reuse the active session`, async ({ page }) => {
    const requests = await fixtureLogin(page, role, true);
    const documents: string[] = [];
    page.on('request', request => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
        documents.push(new URL(request.url()).pathname);
      }
    });
    const sessionChecks = () => requests.filter(url => url.includes('/auth/firebase/session/')).length;
    const before = sessionChecks();
    const sidebar = page.getByRole('navigation', { name: 'Workspace' });
    await sidebar.getByRole('link', { name: 'Maintenance' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/${role}/maintenance`);

    // Multiple clicks before React renders still create ordered history entries.
    await sidebar.evaluate(nav => {
      for (const label of ['Inspections', 'Condition history', 'Documents']) {
        const link = Array.from(nav.querySelectorAll('a')).find(a => a.textContent === label);
        link!.click();
      }
    });
    await expect(page).toHaveURL(`/${role}/documents`);
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Condition history', exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(`/${role}/inspections`);
    await page.goForward();
    await expect(page).toHaveURL(`/${role}/history`);
    expect(documents).toEqual([]);
    expect(sessionChecks()).toBe(before);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Condition history', exact: true })).toBeVisible();
    expect(documents).toEqual([`/${role}/history`]);
    expect(sessionChecks()).toBe(before + 1);
  });

  test(`compact ${role} Documents opens an authorized portfolio`, async ({ page }) => {
    await fixtureLogin(page, role);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/api/housing/documents/**', route => {
      if (new URL(route.request().url()).pathname.endsWith('/fixture-pdf/')) {
        expect(route.request().headers().authorization).toMatch(/^Bearer /);
        return route.fulfill({ contentType: 'application/pdf', body: onePagePdf() });
      }
      return route.fulfill({ json: { documents: [{
        id: 'fixture-pdf', unit_id: 'unit1', unit: '1A', property: 'Fixture rental',
        name: 'Shared lease.pdf', kind: 'lease', created_at: '2026-12-04T00:00:00Z',
      }], next: null } });
    });
    await page.getByRole('tab', { name: 'History', exact: true }).click();
    await page.getByRole('button', { name: 'Documents', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Documents', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Workspace' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Upload document' })).toHaveCount(role === 'landlord' ? 1 : 0);
    await page.getByRole('button', { name: 'Preview PDF', exact: true }).click();
    await expect(page.getByRole('img', { name: 'PDF page 1', exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Close preview' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF', exact: true }).click();
    const downloaded = await download;
    // Linux WebKit can replace spaces in download filenames with underscores.
    expect(downloaded.suggestedFilename()).toMatch(/^Shared[ _]lease\.pdf$/);
    const stream = await downloaded.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks)).toEqual(onePagePdf());
  });
}

test('desktop and compact screens share history without reloading', async ({ page }) => {
  const requests = await fixtureLogin(page, 'tenant', true);
  const before = requests.filter(url => url.includes('/auth/firebase/session/')).length;
  const documents: string[] = [];
  page.on('request', request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documents.push(new URL(request.url()).pathname);
    }
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('tab', { name: 'Home', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'History', exact: true }).click();
  await expect(page).toHaveURL('/tenant/history');
  await page.getByRole('button', { name: 'Documents', exact: true }).click();
  await expect(page).toHaveURL('/tenant/documents?compact=1');
  await expect(page.getByRole('heading', { name: 'Documents', exact: true })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('tab', { name: 'History', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.goBack();
  await expect(page).toHaveURL('/tenant');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Condition history', exact: true })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL('/tenant/documents?compact=1');
  await page.getByRole('link', { name: 'Back to history' }).click();
  await expect(page.getByRole('tab', { name: 'History', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect(documents).toEqual([]);
  expect(requests.filter(url => url.includes('/auth/firebase/session/'))).toHaveLength(before);
});

test('checking for an invitation stays on desktop and declining returns home', async ({ page }) => {
  await fixtureLogin(page, 'tenant', true);
  const invitationId = 'b'.repeat(32);
  const tenantState = {
    consented: true,
    welcomed: true,
    baselineReviewed: false,
    movePhotos: {},
    unit: null,
    details: null,
    pendingInvite: null,
  };
  let pending = false;
  let declineRequests = 0;
  await page.route('**/api/tenant/state/', route => route.fulfill({
    json: {
      ...tenantState,
      pendingInvite: pending ? {
        id: invitationId,
        email: 'tenant@example.invalid',
        acceptanceMethod: 'firebase-link',
        landlordName: 'Your landlord',
        street: 'Private invitation',
        city: '',
        unit: 'Private',
        bedrooms: '',
        bathrooms: '',
        previewLocked: true,
      } : null,
    },
  }));
  await page.route('**/api/tenant/invite/decline/', route => {
    expect(route.request().postDataJSON()).toEqual({ invitationId });
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    if (++declineRequests === 1) {
      return route.fulfill({ status: 503, json: { detail: 'Try declining again.' } });
    }
    pending = false;
    return route.fulfill({ json: tenantState });
  });
  const check = page.getByRole('button', { name: 'Check for a unit invitation' });
  await check.click();
  await expect(page.getByText('No pending invitations.')).toBeVisible();
  await expect(page).toHaveURL('/tenant');
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toBeVisible();

  pending = true;
  await check.click();
  await expect(page.getByRole('heading', { name: "You've been invited" })).toBeVisible();
  const decline = page.getByRole('button', { name: 'Decline', exact: true });
  const confirm = page.getByRole('dialog', { name: 'Decline invite?' });
  await decline.click();
  await confirm.getByRole('button', { name: 'Go back' }).click();
  expect(declineRequests).toBe(0);
  await decline.click();
  await confirm.getByRole('button', { name: 'Decline', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Try declining again.');
  await decline.click();
  await confirm.getByRole('button', { name: 'Decline', exact: true }).click();
  await expect(page).toHaveURL('/tenant');
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  expect(declineRequests).toBe(2);
});

test('desktop renewal preserves a draft, restricts failed sessions during retry, and removes revoked access', async ({ page }) => {
  await page.clock.install();
  await fixtureLogin(page, 'tenant', true);
  await page.route('**/api/maintenance/units/', route => route.fulfill({
    json: { units: [{ id: 'unit', label: '1A', property: 'Fixture rental' }] },
  }));
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Maintenance' }).click();
  await page.getByRole('link', { name: /Report/ }).first().click();
  const description = page.getByRole('textbox', { name: 'Description', exact: true });
  await description.fill('Kitchen cabinet needs repair');

  const user = {
    id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    email: 'tenant@example.invalid',
    name: 'Web Fixture',
    role: 'tenant',
  };
  type SessionResponse = { status?: number; json: object };
  const responses: Array<(response: SessionResponse) => void> = [];
  await page.route('**/api/auth/firebase/session/', async route => {
    const response = await new Promise<SessionResponse>(resolve => responses.push(resolve));
    await route.fulfill(response);
  });
  await page.clock.fastForward(60_000);
  await expect.poll(() => responses.length).toBe(1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(description).toBeEditable();
  await expect(page.getByText('Checking your session')).toHaveCount(0);
  await description.fill('Kitchen cabinet is loose');
  responses[0]({ json: { user } });
  await expect(description).toHaveValue('Kitchen cabinet is loose');

  await page.clock.fastForward(60_000);
  await expect.poll(() => responses.length).toBe(2);
  responses[1]({ status: 503, json: { detail: 'Session service unavailable.' } });
  await expect(page.getByRole('alert')).toHaveText('Session service unavailable.');
  await expect(page.getByRole('heading', { name: 'Report maintenance' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry session check' }).click();
  await expect.poll(() => responses.length).toBe(3);
  await expect(page.getByRole('heading', { name: 'Report maintenance' })).toHaveCount(0);
  responses[2]({ json: { user } });
  await expect(description).toHaveValue('Kitchen cabinet is loose');

  await page.clock.fastForward(60_000);
  await expect.poll(() => responses.length).toBe(4);
  responses[3]({ status: 401, json: { detail: 'Session revoked.' } });
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(description).toHaveCount(0);
});

test('desktop tenant maintenance and report stay in the workspace', async ({ page }) => {
  await fixtureLogin(page, 'tenant', true);
  await page.route('**/api/maintenance/units/', route => route.fulfill({
    json: { units: [{ id: 'unit', label: '1A', property: 'Fixture rental' }] },
  }));
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Maintenance' }).click();
  await expect(page.getByRole('heading', { name: 'Maintenance', exact: true })).toBeVisible();
  await page.getByRole('link', { name: /Report/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Report maintenance', exact: true })).toBeVisible();
  await expect(page.getByLabel('Description', { exact: true })).toBeEditable();
  await expect(page.locator('.dw-legacy-flow')).toHaveCount(0);
});

test('desktop baseline can start from an existing unit and template', async ({ page }) => {
  await fixtureLogin(page, 'landlord', true);
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toBeVisible();
  await page.route('**/api/landlord/state/', route => route.fulfill({
    json: {
      consented: true,
      activity: [],
      properties: [{
        id: 'property1',
        street: 'Fixture rental',
        units: [{
          id: 'unit1',
          name: '1A',
          areas: ['Laundry room', 'Entry', 'Kitchen', 'Bath', 'Bedroom'],
        }],
      }],
    },
  }));
  const configured = guidedFixture.steps.map((step, index) => ({
    ...step,
    id: `configured-${index}`,
    room: index === 0 ? 'Laundry room' : step.room,
  }));
  let selectedTemplate: string | undefined;
  await page.route('**/api/guided-inspections/options/', route => route.fulfill({
    json: {
      units: [{ id: 'unit1', property: 'Fixture rental', label: '1A', configured_steps: configured }],
      templates: [
        { id: 'other-template', name: 'Older layout', version: 1,
          steps: configured.map(step => ({ ...step, instructions: 'Old instructions' })) },
        { id: 'current-template', name: 'Current layout', version: 1, steps: configured },
      ],
      default_steps: guidedFixture.steps,
    },
  }));
  await page.route('**/api/guided-inspections/units/unit1/baselines/', route => {
    if (route.request().method() === 'POST') {
      selectedTemplate = route.request().postDataJSON().template_id;
      return route.fulfill({ json: { draft: { ...guidedFixture, status: 'draft', steps: configured } } });
    }
    return route.fulfill({ json: { status: 'missing', drafts: [], versions: [] } });
  });
  await page.waitForLoadState('networkidle');
  await page.goto('/landlord/baseline/unit1');
  await expect(page.getByRole('heading', { name: 'Move-in baseline' })).toBeVisible();
  await expect(page.getByLabel('Property and unit')).toHaveValue('unit1');
  await page.getByRole('link', { name: 'Rename, add or remove areas' }).click();
  await expect(page.getByRole('heading', { name: 'Edit unit' })).toBeVisible();
  await expect(page.getByLabel(/Inspection areas/)).toHaveValue(/Laundry room/);
  await page.goBack();
  await expect(page.getByLabel('Inspection area template')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record baseline', exact: true })).toBeDisabled();
  await expect(page.locator('.dw-legacy-flow')).toHaveCount(0);
  await page.getByRole('button', { name: /Use this unit.s current areas/ }).click();
  await expect(page.getByRole('button', { name: /Laundry room/ })).toBeVisible();
  expect(selectedTemplate).toBe('current-template');
});

for (const role of ['landlord', 'tenant'] as const) {
  test(`desktop ${role} navigation keeps every sidebar route in the workspace`, async ({ page }) => {
    test.setTimeout(90000); // Two themes require up to 20 authenticated page loads.
    await fixtureLogin(page, role, true);
    const navigation = page.getByRole('navigation', { name: 'Workspace' });
    await expect(navigation).toBeVisible();
    const links = await navigation.getByRole('link').evaluateAll(nodes =>
      nodes.map(node => ({ name: node.textContent!.trim(), href: node.getAttribute('href')! })),
    );
    links.push({ name: 'Notifications', href: `/${role}/notifications` });
    links.push({ name: 'Settings', href: `/${role}/settings` });
    await page.waitForLoadState('networkidle');
    for (const theme of ['original', 'dark']) {
      await page.evaluate(theme => localStorage.setItem('leaseguard.desktopTheme', theme), theme);
      for (const { name, href } of links) {
        await page.goto(href);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('.dw-bar')).toContainText(name);
        await expect(page.locator('.dw-workspace h1')).toBeVisible();
        await expect(page.locator('.dw-legacy-flow')).toHaveCount(0);
        await expect(page).toHaveURL(new RegExp(href + '$'));
        await page.waitForLoadState('networkidle');
      }
    }
  });
}

test('compact Properties Map reveals the selected confirmed property card', async ({ page }) => {
  await fixtureLogin(page, 'landlord');
  await expect(page.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForLoadState('networkidle');
  await page.route('**/api/landlord/state/', route => route.fulfill({
    json: {
      consented: true, activity: [],
      properties: ['One', 'Two'].map((name, i) => ({
        id: name, street: name + ' rental', city: 'Test', placeId: name,
        location: { latitude: 40 + i, longitude: -73 }, units: [],
      })),
    },
  }));
  await interceptMaps(page);
  await page.goto('/landlord/properties');
  await page.getByRole('button', { name: 'Map view', exact: true }).click();
  const map = page.getByLabel('Interactive Google map');
  await expect(map).toBeInViewport();
  await map.getByRole('button', { name: 'Marker Two rental' }).click();
  await expect(page.getByTestId('property-card-Two')).toBeVisible();
  await expect(page.getByTestId('property-card-One')).toHaveCount(0);
  await page.getByRole('button', { name: 'List view', exact: true }).click();
  await expect(page.getByTestId('property-card-One')).toBeVisible();
});


test('desktop unit history links shared feedback and the same finalized document', async ({ page }) => {
  await fixtureLogin(page, 'tenant', true);
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  const checkpoint = { id: 'current', step_id: guidedFixture.steps[0].id, slot: 0, state: 'ready' };
  const current = { ...guidedFixture, status: 'reviewed', has_report: true,
    photos: [checkpoint], baseline_photos: [{ ...checkpoint, id: 'baseline' }],
    reviewed_at: '2026-12-02T17:00:00Z', shared_review_notes: 'Please monitor the window seal.',
    confirmed_findings: [{ room: 'Bedroom', description: 'Loose window seal' }],
    activity: [{ action: 'assigned', at: '2026-12-01T17:00:00Z' },
               { action: 'review-completed', at: '2026-12-02T17:00:00Z' }] };
  await page.route('**/api/guided-inspections/', route => route.fulfill({ json: { inspections: [current], next: null } }));
  await page.route('**/api/guided-inspections/' + current.id + '/', route => route.fulfill({ json: { inspection: current } }));
  const jpeg = await photoJpeg(page, 40, 28);
  await page.route('**/api/guided-inspections/' + current.id + '/photos/**', route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    return route.fulfill({ contentType: 'image/jpeg', body: jpeg });
  });
  await page.route('**/api/housing/documents/', route => route.fulfill({ json: { documents: [{
    id: current.id, inspection_id: current.id, unit_id: current.unit_id,
    name: 'Periodic inspection report.pdf', property: current.property, unit: current.unit,
    kind: 'inspection-report', created_at: '2026-12-02T17:01:00Z',
  }], next: null } }));
  await page.goto('/tenant/history');
  await expect(page.getByRole('heading', { name: 'Condition records' })).toBeVisible();
  await expect(page.locator('.dw-record h3')).toHaveText([
    'Inspection report available', 'Inspection review completed', 'Inspection scheduled',
  ]);
  await page.getByRole('article').filter({ hasText: 'Inspection review completed' }).getByRole('link').click();
  await expect(page.getByText('Please monitor the window seal.')).toBeVisible();
  await expect(page.getByText('Loose window seal', { exact: false })).toBeVisible();
  const report = page.getByRole('link', { name: 'View finalized report' });
  await expect(report).toHaveAttribute('href', '/tenant/documents/report/' + current.id);
  await report.click();
  await expect(page.getByRole('img', { name: 'Baseline photo 1' })).toHaveJSProperty('naturalWidth', 40);
  await expect(page.getByRole('img', { name: 'Submitted photo 1' })).toHaveJSProperty('naturalWidth', 40);
  await expect(page.getByText('Photo unavailable')).toHaveCount(0);
});

for (const role of ['landlord', 'tenant'] as const) {
  test(`${role} finalized report uses comparison evidence and matches the remaining slot`, async ({ page }) => {
    await fixtureLogin(page, role, true);
    const step = { ...guidedFixture.steps[0], count: 2 };
    const photo = (id: string, slot: number) => ({ id, step_id: step.id, slot, state: 'ready' });
    const record = {
      ...guidedFixture,
      status: 'reviewed',
      has_report: true,
      steps: [step],
      photos: [photo('current-0', 0), photo('current-1', 1)],
      baseline_photos: [photo('fallback-1', 1), photo('fallback-0', 0)],
      report_baseline_comparisons: {
        'current-0': { id: 'comparison-a', baseline_photo_id: 'comparison-photo-0' },
      },
    };
    const api = '**/api/guided-inspections/' + record.id + '/';
    await page.route(api, route => route.fulfill({ json: { inspection: record } }));
    const requested: string[] = [];
    await page.route(api + 'photos/**', route => {
      expect(route.request().headers().authorization).toMatch(/^Bearer /);
      const url = new URL(route.request().url());
      requested.push(url.pathname.split('/photos/')[1] + url.search);
      return route.fulfill({
        contentType: 'image/png',
        body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/1ioAAAAASUVORK5CYII=', 'base64'),
      });
    });
    await page.route('**/api/housing/documents/' + record.id + '/', route => {
      expect(route.request().headers().authorization).toMatch(/^Bearer /);
      return route.fulfill({ contentType: 'application/pdf', body: onePagePdf() });
    });
    await page.goto(`/${role}/documents/report/${record.id}`);
    await expect(page.getByRole('heading', { name: 'Finalized inspection' })).toBeVisible();
    await expect.poll(() => requested.slice().sort()).toEqual([
      'comparison-photo-0/?comparison=comparison-a', 'current-0/', 'current-1/', 'fallback-1/?baseline=1',
    ]);
    await expect(page.getByText('No photo available')).toHaveCount(0);
    await page.getByRole('button', { name: 'Preview PDF', exact: true }).click();
    await expect(page.getByRole('img', { name: /PDF page 1/ })).toBeVisible();
  });
}


for (const desktop of [false, true]) {
  test(`${desktop ? 'desktop' : 'compact'} appointment picker saves distinct times in the selected zone`, async ({ page }) => {
    await fixtureLogin(page, 'landlord', desktop);
    await page.route('**/api/guided-inspections/options/', route => route.fulfill({
      json: { units: [{
        id: 'unit1', property: 'Fixture rental', label: '1A',
        tenants: [{ id: 'tenant1', label: 'Fixture tenant' }],
      }] },
    }));
    let offer: unknown;
    await page.route('**/api/housing/appointments/', route => {
      if (route.request().method() === 'POST') offer = route.request().postDataJSON();
      return route.fulfill({ json: { appointments: [] } });
    });
    await page.goto('/landlord/appointments');
    if (desktop) {
      await page.getByRole('combobox', { name: 'Unit', exact: true }).selectOption('unit1');
      await page.getByRole('combobox', { name: 'Tenant', exact: true }).selectOption('tenant1');
    } else {
      await page.getByText('Fixture rental · 1A', { exact: true }).click();
      await page.getByText('Fixture tenant', { exact: true }).click();
    }
    await page.getByLabel('Time zone', { exact: true }).fill('America/Los_Angeles');
    await page.getByLabel(desktop ? 'Date' : 'Offered date', { exact: true }).fill('2099-06-01');
    const add = page.getByRole('button', {
      name: desktop ? 'Add time' : 'Add offered time', exact: true,
    });
    await expect(add).toBeDisabled();
    async function pick(minute: string) {
      await page.getByRole('button', { name: 'Hour, 9' }).click();
      await page.getByRole('button', { name: 'Set hour 2', exact: true }).click();
      await page.getByRole('button', { name: 'Minutes, 00' }).click();
      await page.getByRole('button', { name: `Set minutes ${minute}`, exact: true }).click();
      await page.getByRole('radio', { name: 'PM', exact: true }).click();
    }
    await pick('07');
    await add.click();
    await pick('07');
    await expect(add).toBeDisabled();
    await page.getByRole('button', { name: 'Minutes, 07' }).click();
    await page.getByRole('button', { name: 'Set minutes 08' }).click();
    await add.click();
    await page.getByRole('button', { name: 'Remove 2099-06-01 14:07' }).click();
    await page.getByRole('button', { name: 'Save offered times' }).click();
    await expect.poll(() => offer).toMatchObject({
      unit_id: 'unit1',
      tenant_id: 'tenant1',
      timezone: 'America/Los_Angeles',
      slots: ['2099-06-01T14:08'],
    });
  });
}

test('desktop appointments display a confirmed time in the offered timezone', async ({ page }) => {
  await fixtureLogin(page, 'tenant', true);
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  await page.route('**/api/housing/appointments/', route => route.fulfill({ json: { appointments: [{
    id: 'appointment', property: 'Test rental', unit: 'Unit A',
    timezone: 'America/New_York', status: 'confirmed', revision: 2,
    slots: [{ id: 'morning', at: '2030-01-04T09:00:00-05:00' }, { id: 'selected', at: '2030-01-05T14:00:00-05:00' }],
    tenant_slots: ['selected'], confirmed_slot: 'selected',
    history: [{ action: 'confirm', at: '2029-12-07T12:00:00-05:00' }],
  }] } }));
  await page.goto('/tenant/appointments');
  await expect(page.getByRole('heading', { name: 'In-person appointments' })).toBeVisible();
  await expect(page.getByText('America/New_York')).toBeVisible();
  await expect(page.getByText('Appointment confirmed', { exact: false })).toBeVisible();
  await expect(page.locator('.dw-legacy-flow')).toHaveCount(0);
});
