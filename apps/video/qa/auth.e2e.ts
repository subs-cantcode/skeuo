import { expect, test, type Page } from '@playwright/test';

/**
 * Full-stack browser smoke test for server accounts. It needs the API and
 * PostgreSQL running behind the web app (for example `npm run dev` from the
 * repository root). Layout suites mock only GET /api/auth/me instead.
 */
test.skip(
  process.env.SKEOU_E2E_API !== '1',
  'Requires the API + PostgreSQL. Set SKEOU_E2E_API=1 and PLAYWRIGHT_BASE_URL=http://localhost:5173.',
);

const LONG_DISPLAY_NAME = 'A Very Long Display Name That Fills Sixty Characters!!';

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, 'no page-level horizontal scroll').toBeLessThanOrEqual(1);
}

test('register, persist session, sign out and sign back in through the real API', async ({
  page,
  context,
}) => {
  const stamp = Date.now().toString(36);
  const email = `e2e-${stamp}@example.com`;
  const handle = `e2e_${stamp}`;
  const password = 'correct-horse-battery-staple';
  const displayName = 'E2E Owner';

  await page.goto('/signin?mode=register');
  await page.getByLabel('Display name').fill(displayName);
  await page.getByLabel('Channel handle').fill(handle);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.locator('.account__summary')).toContainText(displayName);
  await expect(page.locator('.account__summary')).toContainText('Signed in as');

  const cookies = await context.cookies();
  const session = cookies.find((cookie) => cookie.name === 'skeuo_session');
  expect(session).toBeTruthy();
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe('Lax');

  await page.goto('/channel/me');
  await expect(page.getByRole('heading', { level: 1, name: displayName })).toBeVisible();
  await expect(page.getByText(`@${handle}`).first()).toBeVisible();

  const stored = (await page.evaluate(() => localStorage.getItem('skeuo.video.state.v1'))) ?? '';
  expect(stored).not.toContain(email);
  expect(stored).not.toContain(password);
  expect(stored).not.toContain('profile');
  expect(stored).not.toContain('skeuo_session');

  await page.reload();
  await expect(page.locator('.account__summary')).toContainText(displayName);

  await page.locator('.account__summary').click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true }).first()).toBeVisible();
  await expect(
    (await context.cookies()).find((cookie) => cookie.name === 'skeuo_session'),
  ).toBeUndefined();

  await page.goto('/signin?next=%2Fwatch%2Fv-harbour');
  await page.getByLabel('Email').fill(email.toUpperCase());
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByRole('heading', { level: 1, name: /Harbour Lights/i })).toBeVisible();
  await expect(page.locator('.account__summary')).toContainText(displayName);
});

test.describe('mobile account flow', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('register, open own channel and sign out without horizontal overflow', async ({
    page,
    context,
  }) => {
    const stamp = Date.now().toString(36);
    const email = `mobile-${stamp}@example.com`;
    const handle = `mobile_${stamp}`;
    const password = 'correct-horse-battery-staple';

    await page.goto('/signin?mode=register');
    await expectNoHorizontalOverflow(page);
    await page.getByLabel('Display name').fill(LONG_DISPLAY_NAME);
    await page.getByLabel('Channel handle').fill(handle);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.locator('.account__summary')).toContainText(LONG_DISPLAY_NAME);
    await expectNoHorizontalOverflow(page);
    const summary = await page.locator('.account__summary').boundingBox();
    expect(summary).not.toBeNull();
    expect(summary!.x).toBeGreaterThanOrEqual(0);
    expect(summary!.x + summary!.width).toBeLessThanOrEqual(391);

    await page.locator('.account__summary').click();
    const channelLink = page.locator('.account__list').getByRole('link', { name: 'My channel' });
    await expect(channelLink).toBeVisible();
    const linkBox = await channelLink.boundingBox();
    expect(linkBox).not.toBeNull();
    expect(linkBox!.x).toBeGreaterThanOrEqual(0);
    expect(linkBox!.x + linkBox!.width).toBeLessThanOrEqual(391);
    await channelLink.click();

    await expect(
      page.getByRole('heading', { level: 1, name: LONG_DISPLAY_NAME }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.locator('.account__summary').click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('link', { name: 'Sign in', exact: true }).first()).toBeVisible();
    await expect(
      (await context.cookies()).find((cookie) => cookie.name === 'skeuo_session'),
    ).toBeUndefined();
    await expectNoHorizontalOverflow(page);
  });
});
