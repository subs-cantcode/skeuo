import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import { safeAccountReturn } from './lib/accountApi';
import { AppStoreProvider } from './store/AppStore';

const account = { id: 'account-1', name: 'Jo Example', handle: 'jo_example', createdAt: '2026-01-02T00:00:00Z', email: 'jo@example.test' };
const channel = { id: 'channel-1', name: account.name, handle: account.handle, createdAt: account.createdAt, bio: 'Jo’s test channel' };
let signedIn = false;
let registered = false;

function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><AppStoreProvider><AppRoutes /></AppStoreProvider></MemoryRouter>);
}

const response = (data: object, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json' },
});

beforeEach(() => {
  window.localStorage.clear();
  signedIn = false;
  registered = false;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.credentials).toBe('same-origin');
    if (url === '/api/auth/me') return response({ user: signedIn ? account : null });
    if (url === '/api/channels') return response({ channels: registered ? [channel] : [] });
    if (url === '/api/channels/jo_example') return response({ channel });
    if (url === '/api/auth/register') {
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({ email: account.email, password: 'long-test-password', name: account.name, handle: account.handle });
      registered = true;
      signedIn = true;
      return response({ user: account }, 201);
    }
    if (url === '/api/auth/login') {
      if (JSON.parse(String(init?.body)).password !== 'long-test-password') {
        return response({ error: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' }, 401);
      }
      signedIn = true;
      return response({ user: account });
    }
    if (url === '/api/auth/logout') {
      signedIn = false;
      return new Response(null, { status: 204 });
    }
    return response({ error: 'NOT_FOUND', message: 'Not found.' }, 404);
  }));
});

afterEach(() => vi.unstubAllGlobals());

it('registers a real account, routes to its channel, restores and clears its session', async () => {
  const user = userEvent.setup();
  const view = renderAt('/signin?mode=register&next=%2Fchannel%2Fjo_example');
  await user.type(await screen.findByLabelText('Display name'), account.name);
  await user.type(screen.getByLabelText('Channel handle'), '@JO_EXAMPLE');
  await user.type(screen.getByLabelText('Email'), account.email);
  await user.type(screen.getByLabelText('Password'), 'long-test-password');
  await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Create account' }));
  expect(await screen.findByRole('heading', { name: account.name, level: 1 })).toBeInTheDocument();

  view.unmount();
  renderAt('/channel/jo_example?tab=about');
  expect(await screen.findByText(channel.bio)).toBeInTheDocument();
  const menu = (await screen.findByText('Signed in as')).closest('details')!;
  await user.click(within(menu).getByText('Signed in as'));
  await user.click(within(menu).getByRole('button', { name: 'Sign out' }));
  await waitFor(() => expect(signedIn).toBe(false));
  expect(await screen.findByRole('heading', { name: account.name, level: 1 })).toBeInTheDocument();
  expect(screen.queryByText('Signed in as')).not.toBeInTheDocument();
  expect(Object.keys(localStorage).filter((key) => key.startsWith('skeuo.video.library.v2'))
    .map((key) => localStorage.getItem(key)).join(' ')).not.toContain('jo@example.test');
});

it('ignores old browser-only profiles and shows failed login without signing in', async () => {
  localStorage.setItem('skeuo.video.state.v1', JSON.stringify({ profile: { name: 'Someone else', handle: 'old_local' } }));
  const user = userEvent.setup();
  renderAt('/signin?next=%2F%2Fevil.example');
  await user.type(await screen.findByLabelText('Email'), account.email);
  await user.type(screen.getByLabelText('Password'), 'bad-password');
  await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
  expect(screen.queryByText('Signed in as')).not.toBeInTheDocument();
  const password = screen.getByLabelText('Password');
  await user.clear(password);
  await user.type(password, 'long-test-password');
  await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('heading', { name: /Videos Being Watched Now/i })).toBeInTheDocument();
});

it('loads a direct public channel even if it is not in the directory response', async () => {
  renderAt('/channel/jo_example?tab=about');
  expect(await screen.findByText(channel.bio)).toBeInTheDocument();
  expect(fetch).toHaveBeenCalledWith('/api/channels/jo_example', expect.objectContaining({ method: 'GET' }));
});

it('only permits a same-site return path', () => {
  expect(safeAccountReturn('/channel/jo_example?tab=about#nav')).toBe('/channel/jo_example?tab=about#nav');
  for (const value of ['//example.com', '/\\example.com', 'https://example.com', '/signin?next=/watch/one']) {
    expect(safeAccountReturn(value)).toBe('/');
  }
});

it('keeps the guest library separate after signing into an account', async () => {
  localStorage.setItem('skeuo.video.library.v2:guest', JSON.stringify({ votes: { 'v-harbour': 'up' } }));
  localStorage.setItem('skeuo.video.library.v2:account:' + account.id, JSON.stringify({ votes: { 'v-harbour': 'down' } }));
  signedIn = true;
  renderAt('/watch/v-harbour');
  expect(await screen.findByText('Signed in as')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /dislikes$/i })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: /[0-9] likes$/i })).toHaveAttribute('aria-pressed', 'false');
  const votes = localStorage.getItem('skeuo.video.library.v2:guest');
  expect(JSON.parse(String(votes)).votes).toEqual({ 'v-harbour': 'up' });
  const accountVotes = localStorage.getItem('skeuo.video.library.v2:account:' + account.id);
  expect(JSON.parse(String(accountVotes)).votes).toEqual({ 'v-harbour': 'down' });
});

it('does not collect account details on a deployment without an accounts database', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url === '/api/auth/me'
    ? response({ error: 'ACCOUNTS_NOT_CONFIGURED', message: 'Accounts are not enabled on this deployment.' }, 503)
    : response({ channels: [] })));
  renderAt('/signin?mode=register');
  expect(await screen.findByText('Accounts are not enabled on this deployment.')).toBeInTheDocument();
  const main = within(screen.getByRole('main'));
  expect(main.queryByLabelText('Email')).not.toBeInTheDocument();
  expect(main.queryByLabelText('Password')).not.toBeInTheDocument();
  expect(main.getByRole('link', { name: 'browse videos' })).toHaveAttribute('href', '/videos');
});
