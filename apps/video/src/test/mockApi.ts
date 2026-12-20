import { vi } from 'vitest';

export const testSession = {
  user: {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'ada@example.com',
    displayName: 'Ada Lovelace',
    handle: 'ada_lovelace',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  channel: {
    id: '22222222-2222-4222-8222-222222222222',
    ownerId: '11111111-1111-4111-8111-111111111111',
    name: 'Ada Lovelace',
    handle: 'ada_lovelace',
    bio: "This is Ada Lovelace's channel on Skeuo Video.",
    createdAt: '2026-01-01T00:00:00.000Z',
  },
};

export function apiJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export type MockHandler = (
  url: string,
  init?: RequestInit,
) => Response | Promise<Response>;

export function mockFetch(handler: MockHandler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export function mockUnauthenticated() {
  return mockFetch((url) =>
    url.endsWith('/api/auth/me')
      ? apiJson(
          { error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' } },
          401,
        )
      : apiJson({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404),
  );
}

export function mockAuthenticated(session = testSession) {
  return mockFetch((url) => {
    if (url.endsWith('/api/auth/me')) return apiJson(session);
    if (url.endsWith('/api/auth/logout')) return apiJson({ ok: true });
    return apiJson({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
  });
}
