import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { Pagination } from '../components/Pagination';
import { SortTabs } from '../components/SortTabs';
import { VideoCard } from '../components/VideoCard';
import { plural } from '../lib/format';
import { paginate, parsePage } from '../lib/pagination';
import { sortVideos, type VideoSort } from '../lib/sort';
import { usePageTitle } from '../lib/usePageTitle';
import { useStore } from '../store/AppStore';

const SORTS: Array<{ key: Extract<VideoSort, 'newest' | 'views'>; label: string }> = [
  { key: 'views', label: 'Most viewed' },
  { key: 'newest', label: 'Recently added' },
];

export function BrowsePage() {
  usePageTitle('Browse videos');
  const { videos } = useStore();
  const [params] = useSearchParams();
  const sort: VideoSort = params.get('sort') === 'newest' ? 'newest' : 'views';
  const paged = paginate(sortVideos(videos, sort), parsePage(params.get('page')), 12);

  return (
    <>
      <div className="breadcrumb">
        <Link to="/">Home</Link> <span aria-hidden="true">›</span> Videos
      </div>
      <h1 className="page-title">Browse videos</h1>
      <p className="lede">Browse the whole library, or <Link to="/categories">browse by category</Link>.</p>
      <SortTabs
        options={SORTS.map((option) => ({
          ...option,
          href: option.key === 'views' ? '/videos' : '/videos?sort=newest',
        }))}
        current={sort}
      />
      {paged.items.length ? (
        <>
          <p className="meta results-count">{paged.total} {plural(paged.total, 'video')}</p>
          <div className="video-grid">
            {paged.items.map((video) => <VideoCard key={video.id} video={video} />)}
          </div>
          <Pagination page={paged.page} pageCount={paged.pageCount} />
        </>
      ) : (
        <EmptyState title="No videos yet">
          <p>No videos have been added to the library.</p>
        </EmptyState>
      )}
    </>
  );
}
