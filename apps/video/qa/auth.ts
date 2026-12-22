import type { Page } from '@playwright/test';

/**
 * Browser layout suites do not need a database or API process. Mock just the
 * session endpoint so authenticated pages render; API behaviour is covered by
 * apps/api integration tests and the full-stack smoke run.
 */
export const QA_SESSION = {
  user: {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'qa@example.com',
    displayName: 'QA User',
    handle: 'qa_user',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  channel: {
    id: '22222222-2222-4222-8222-222222222222',
    ownerId: '11111111-1111-4111-8111-111111111111',
    name: 'QA User',
    handle: 'qa_user',
    bio: "This is QA User's channel on Skeuo Video.",
    createdAt: '2026-01-01T00:00:00.000Z',
  },
};

export async function mockSignedIn(
  page: Page,
  session: typeof QA_SESSION = QA_SESSION,
): Promise<void> {
  await page.route('**/api/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(session),
    });
  });
}

export async function mockSignedOut(page: Page): Promise<void> {
  await page.route('**/api/auth/me', async (route) => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' },
      }),
    });
  });
}
