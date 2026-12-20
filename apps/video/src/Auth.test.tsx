import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import { AppStoreProvider } from './store/AppStore';
import {
  apiJson,
  mockAuthenticated,
  mockFetch,
  mockUnauthenticated,
  testSession,
} from './test/mockApi';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppStoreProvider>
        <AppRoutes />
      </AppStoreProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  mockUnauthenticated();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('authentication integration', () => {
  it('restores an existing session from the API cookie and shows the real profile', async () => {
    const fetchMock = mockAuthenticated();
    renderAt('/');

    expect(await screen.findByText(/Ada Lovelace/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/me',
      expect.objectContaining({ method: 'GET', credentials: 'include' }),
    );

    // Local-only profile objects are no longer trusted.
    expect(window.localStorage.getItem('skeuo.video.state.v1') ?? '').not.toContain('profile');
  });

  it('ignores a legacy browser-local profile when the server session is missing', async () => {
    window.localStorage.setItem(
      'skeuo.video.state.v1',
      JSON.stringify({ profile: { name: 'Fake User', handle: 'fake' } }),
    );
    renderAt('/');

    expect(await screen.findByRole('link', { name: /^Sign in$/i })).toBeInTheDocument();
    expect(screen.queryByText(/Fake User/)).toBeNull();
  });

  it('logs in through the API and redirects to the requested page', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/api/auth/me')) {
        return apiJson(
          { error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' } },
          401,
        );
      }
      if (url.endsWith('/api/auth/login') && init?.method === 'POST') {
        return apiJson(testSession);
      }
      return apiJson({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });

    const user = userEvent.setup();
    renderAt('/signin?next=%2Fwatch%2Fv-harbour');
    await screen.findByLabelText('Email');
    await user.type(screen.getByLabelText('Email'), 'ADA@example.com ');
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery-staple');
    await user.click(screen.getByRole('button', { name: /^Sign in$/i }));

    expect(
      await screen.findByRole('heading', { level: 1, name: /Harbour Lights/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Signed in as/i)).toBeInTheDocument();

    const loginCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/api/auth/login'),
    );
    expect(loginCall?.[1]).toMatchObject({
      method: 'POST',
      credentials: 'include',
    });
    expect(JSON.parse(String(loginCall?.[1]?.body))).toEqual({
      email: 'ada@example.com',
      password: 'correct-horse-battery-staple',
    });

    const stored = window.localStorage.getItem('skeuo.video.state.v1') ?? '';
    expect(stored).not.toContain('correct-horse-battery-staple');
    expect(stored).not.toContain('ada@example.com');
    expect(stored).not.toContain('profile');
  });

  it('registers an account through the API', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/api/auth/me')) {
        return apiJson(
          { error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' } },
          401,
        );
      }
      if (url.endsWith('/api/auth/register') && init?.method === 'POST') {
        return apiJson(testSession, 201);
      }
      return apiJson({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 403);
    });

    const user = userEvent.setup();
    renderAt('/signin?mode=register');
    await screen.findByLabelText('Display name');
    await user.type(screen.getByLabelText('Display name'), 'Ada Lovelace');
    await user.type(screen.getByLabelText('Channel handle'), '@ada_lovelace');
    await user.type(screen.getByLabelText('Email'), 'ada@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery-staple');
    await user.click(screen.getByRole('button', { name: /^Create account$/i }));

    expect(await screen.findByText(/Signed in as/i)).toBeInTheDocument();

    const registerCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/api/auth/register'),
    );
    expect(JSON.parse(String(registerCall?.[1]?.body))).toEqual({
      displayName: 'Ada Lovelace',
      handle: 'ada_lovelace',
      email: 'ada@example.com',
      password: 'correct-horse-battery-staple',
    });
  });

  it('shows the generic API error for an invalid password', async () => {
    mockFetch((url, init) => {
      if (url.endsWith('/api/auth/me')) {
        return apiJson(
          { error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' } },
          401,
        );
      }
      if (url.endsWith('/api/auth/login') && init?.method === 'POST') {
        return apiJson(
          {
            error: {
              code: 'INVALID_CREDENTIALS',
              message: 'Invalid email or password.',
            },
          },
          401,
        );
      }
      return apiJson({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });

    const user = userEvent.setup();
    renderAt('/signin');
    await user.type(await screen.findByLabelText('Email'), 'ada@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: /^Sign in$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid email or password.',
    );
    expect(screen.queryByText(/Signed in as/i)).toBeNull();
  });

  it('shows field errors returned by the API for a duplicate handle', async () => {
    mockFetch((url, init) => {
      if (url.endsWith('/api/auth/me')) {
        return apiJson(
          { error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' } },
          401,
        );
      }
      if (url.endsWith('/api/auth/register') && init?.method === 'POST') {
        return apiJson(
          {
            error: {
              code: 'HANDLE_TAKEN',
              message: 'That handle is already taken.',
              fields: { handle: 'That handle is already taken.' },
            },
          },
          409,
        );
      }
      return apiJson({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });

    const user = userEvent.setup();
    renderAt('/signin?mode=register');
    await screen.findByLabelText('Display name');
    await user.type(screen.getByLabelText('Display name'), 'Grace Hopper');
    await user.type(screen.getByLabelText('Channel handle'), 'grace_hopper');
    await user.type(screen.getByLabelText('Email'), 'grace@example.com');
    await user.type(screen.getByLabelText('Password'), 'a-long-enough-password');
    await user.click(screen.getByRole('button', { name: /^Create account$/i }));

    expect(await screen.findByText(/That handle is already taken\./)).toBeInTheDocument();
  });

  it('reports network errors without signing the visitor in', async () => {
    mockFetch(() => Promise.reject(new TypeError('network down')));
    const user = userEvent.setup();
    renderAt('/signin');
    await user.type(await screen.findByLabelText('Email'), 'ada@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery-staple');
    await user.click(screen.getByRole('button', { name: /^Sign in$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Could not reach the Skeuo API/i,
    );
  });

  it('logs out through the API, clears the profile, and keeps local user data', async () => {
    window.localStorage.setItem(
      'skeuo.video.state.v1',
      JSON.stringify({ subscriptions: ['northlight'], playlists: [] }),
    );
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/api/auth/me')) return apiJson(testSession);
      if (url.endsWith('/api/auth/logout') && init?.method === 'POST') {
        return apiJson({ ok: true });
      }
      return apiJson({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });

    const user = userEvent.setup();
    renderAt('/');
    const summary = await screen.findByText(/Signed in as/i);
    await user.click(summary);
    await user.click(screen.getByRole('button', { name: /^Sign out$/i }));

    expect((await screen.findAllByRole('link', { name: /^Sign in$/i })).length).toBeGreaterThan(0);
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => String(url).endsWith('/api/auth/logout') && init?.method === 'POST',
      ),
    ).toBe(true);
    await waitFor(() => {
      const state = JSON.parse(window.localStorage.getItem('skeuo.video.state.v1') ?? '{}');
      expect(state.subscriptions).toEqual(['northlight']);
      expect(state.profile).toBeUndefined();
    });
  });

  it('handles an expired session as signed out', async () => {
    mockFetch((url) => {
      if (url.endsWith('/api/auth/me')) {
        return apiJson(
          { error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' } },
          401,
        );
      }
      return apiJson({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });
    renderAt('/subscriptions');

    expect(await screen.findByText(/Subscriptions are per account/i)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^Sign in$/i }).length).toBeGreaterThan(0);
  });
});
