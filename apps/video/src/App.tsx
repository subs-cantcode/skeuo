import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Layout } from './components/Layout';
import { BrowsePage } from './pages/BrowsePage';
import { CategoriesPage } from './pages/CategoriesPage';
import { categoryHref } from './lib/categoryHref';
import { CategoryPage } from './pages/CategoryPage';
import { ChannelPage } from './pages/ChannelPage';
import { ChannelsPage } from './pages/ChannelsPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlaylistsPage } from './pages/PlaylistsPage';
import { SearchPage } from './pages/SearchPage';
import { SignInPage } from './pages/SignInPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { UploadPage } from './pages/UploadPage';
import { WatchPage } from './pages/WatchPage';

/** Route table, exported separately so tests can mount it in a MemoryRouter. */
export function AppRoutes() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/watch/:id" element={<WatchPage />} />
        <Route path="/channel/:id" element={<ChannelPage />} />
        <Route path="/channels" element={<ChannelsPage />} />
        <Route path="/subscriptions" element={<SubscriptionsPage />} />
        <Route path="/results" element={<SearchPage />} />
        <Route path="/playlists" element={<PlaylistsPage />} />
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/signin" element={<SignInPage />} />
        <Route path="/videos" element={<BrowsePage />} />
        <Route path="/videos/:category" element={<LegacyCategoryRedirect />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/categories/:category" element={<CategoryPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  );
}

function LegacyCategoryRedirect() {
  const { category } = useParams();
  const { search, hash } = useLocation();
  if (!category) return <NotFoundPage />;
  return <Navigate to={categoryHref(category) + search + hash} replace />;
}
