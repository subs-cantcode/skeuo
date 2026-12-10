import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import { AppStoreProvider } from './store/AppStore';

async function renderAt(path: string) {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <AppStoreProvider>
        <AppRoutes />
      </AppStoreProvider>
    </MemoryRouter>,
  );
  await act(async () => {});
  return view;
}

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    new Response(JSON.stringify(url === '/api/auth/me' ? { user: null } : { channels: [] })),
  ));
});

afterEach(() => vi.unstubAllGlobals());

describe('navigation', () => {
  it('keeps the footer navigation without the Colophon', async () => {
    await renderAt('/');
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('heading', { name: 'Account' })).toBeInTheDocument();
    expect(footer.queryByRole('heading', { name: 'Colophon' })).not.toBeInTheDocument();
  });

  it('renders the homepage with its era-style modules', async () => {
    await renderAt('/');
    expect(
      screen.getByRole('heading', { level: 1, name: /Videos Being Watched Now/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Featured Videos/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Recently Uploaded/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Most Popular/i })).toBeInTheDocument();
  });

  it('shows search results for the restored catalog', async () => {
    const user = userEvent.setup();
    await renderAt('/results?q=harbour');

    const links = await screen.findAllByRole('link', { name: /Harbour Lights/i });
    expect(links.length).toBeGreaterThan(0);
    await user.click(links[0]);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /Harbour Lights/i,
      }),
    ).toBeInTheDocument();
  });

  it('labels fictional entries as demonstration content', async () => {
    await renderAt('/watch/v-harbour');
    expect(screen.getByText(/Demonstration entry/i)).toBeInTheDocument();
    expect(screen.getByText(/title, description, duration and/i)).toBeInTheDocument();
  });

  it('shows attribution for the real sample entry', async () => {
    const { container } = await renderAt('/watch/v-mdn-flower');
    const terms = [...container.querySelectorAll('.description__meta dt')].map(
      (node) => node.textContent,
    );
    expect(terms).toContain('Playback:');

    const values = [...container.querySelectorAll('.description__meta dd')]
      .map((node) => node.textContent)
      .join(' ');
    expect(values).toContain('MDN Web Docs sample media');
    expect(values).toContain('CC0 1.0');
  });

  it('renders a channel page from the channel index', async () => {
    const user = userEvent.setup();
    await renderAt('/channels');
    const link = await screen.findByRole('link', { name: /Northlight Films/i });
    await user.click(link);
    expect(
      await screen.findByRole('heading', { level: 1, name: /Northlight Films/i }),
    ).toBeInTheDocument();
  });

  it('requires an account before showing the subscription feed', async () => {
    await renderAt('/subscriptions');
    expect(
      screen.getByRole('heading', { level: 1, name: /Subscriptions/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^Sign in$/i }).length).toBeGreaterThan(0);
    expect(screen.getByText(/Subscriptions are per account/i)).toBeInTheDocument();
  });

  it('falls back to a not-found page for unknown routes', async () => {
    await renderAt('/no-such-page');
    expect(
      screen.getByRole('heading', { level: 1, name: /Page not found/i }),
    ).toBeInTheDocument();
  });
});

describe('video and category browsing', () => {
  it('keeps Videos focused on the sortable and paginated catalog', async () => {
    const user = userEvent.setup();
    await renderAt('/videos');
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('heading', { level: 1, name: 'Browse videos' })).toBeInTheDocument();
    expect(main.queryByRole('list', { name: 'Video categories' })).not.toBeInTheDocument();
    expect(main.getByRole('link', { name: 'Most viewed' })).toHaveAttribute('aria-current', 'true');
    await user.click(main.getByRole('link', { name: 'Recently added' }));
    expect(main.getByRole('link', { name: 'Recently added' })).toHaveAttribute('aria-current', 'true');
    expect(main.getByRole('link', { name: 'Page 2' })).toHaveAttribute('href', '/videos?sort=newest&page=2');
  });

  it('lists topics and counts, then keeps Categories selected inside a topic', async () => {
    const user = userEvent.setup();
    await renderAt('/categories');
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('heading', { level: 1, name: 'Categories' })).toBeInTheDocument();
    expect(main.queryByRole('group', { name: 'Sort videos' })).not.toBeInTheDocument();
    const topics = within(main.getByRole('list', { name: 'Video categories' }));
    const howTo = topics.getByRole('link', { name: /^How to & Style \d+ videos?$/ });
    expect(howTo).toHaveAttribute('href', '/categories/How%20to%20%26%20Style');
    await user.click(howTo);
    expect(await main.findByRole('heading', { level: 1, name: 'How to & Style' })).toBeInTheDocument();
    expect(main.getByRole('group', { name: 'Sort videos' })).toBeInTheDocument();
    const primary = within(screen.getByRole('navigation', { name: 'Primary' }));
    expect(primary.getByRole('link', { name: 'Categories' })).toHaveAttribute('aria-current', 'page');
    expect(primary.getByRole('link', { name: 'Videos' })).not.toHaveAttribute('aria-current');
  });

  it('keeps old category URLs working and preserves sorting', async () => {
    await renderAt('/videos/Music?sort=views');
    const main = within(screen.getByRole('main'));
    expect(await main.findByRole('heading', { level: 1, name: 'Music' })).toBeInTheDocument();
    expect(main.getByRole('link', { name: 'Most viewed' })).toHaveAttribute('aria-current', 'true');
    expect(main.getByRole('link', { name: 'Newest' })).toHaveAttribute('href', '/categories/Music');
  });
});
