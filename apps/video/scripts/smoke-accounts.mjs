import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';

const base = process.env.SKEUO_TEST_URL ?? 'http://localhost:5173';
const password = 'disposable-test-password';
const handle = 'smoke_' + Date.now().toString(36);
const email = handle + '@example.com';
const name = 'Preview Smoke Test';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const phone = await browser.newContext(devices['iPhone 13']);
  const page = await phone.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(base + '/signin?mode=register');
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Channel handle').fill(handle);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  const register = page.waitForResponse(r => r.url().endsWith('/api/auth/register'));
  await page.getByRole('button', { name: 'Create account' }).click();
  assert.equal((await register).status(), 201);
  await page.getByText('Signed in as').waitFor();
  await page.reload();
  await page.getByText('Signed in as').waitFor();

  const guest = await browser.newPage();
  guest.setDefaultTimeout(10_000);
  await guest.goto(base + '/channel/' + handle);
  await guest.getByRole('heading', { name, exact: true }).waitFor();
  assert.equal(await guest.getByText(email).count(), 0);

  await page.getByText('Signed in as').click();
  const logout = page.waitForResponse(r => r.url().endsWith('/api/auth/logout'));
  await page.getByRole('button', { name: 'Sign out' }).click();
  assert.equal((await logout).status(), 204);
  await page.goto(base + '/signin');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  const login = page.waitForResponse(r => r.url().endsWith('/api/auth/login'));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  assert.equal((await login).status(), 200);
  await page.getByText('Signed in as').waitFor();
  console.log('PASS: registration, reload, public channel, logout and login at a mobile viewport.');
} finally {
  await browser.close();
}
