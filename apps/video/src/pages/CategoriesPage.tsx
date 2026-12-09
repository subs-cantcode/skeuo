import { Link } from 'react-router-dom';
import { categoryHref } from '../lib/categoryHref';
import { plural } from '../lib/format';
import { usePageTitle } from '../lib/usePageTitle';
import { useStore } from '../store/AppStore';
import { CATEGORIES, type Category } from '../types';

export function CategoriesPage() {
  usePageTitle('Categories');
  const { videos } = useStore();
  const counts = new Map<Category, number>();
  for (const video of videos) {
    counts.set(video.category, (counts.get(video.category) ?? 0) + 1);
  }

  return (
    <>
      <div className="breadcrumb">
        <Link to="/">Home</Link> <span aria-hidden="true">›</span> Categories
      </div>
      <h1 className="page-title">Categories</h1>
      <p className="lede">Choose a topic, or <Link to="/videos">see all videos</Link>.</p>
      <ul className="category-directory" aria-label="Video categories">
        {CATEGORIES.map((category) => {
          const count = counts.get(category) ?? 0;
          return (
            <li key={category}>
              <Link className="category-directory__link" to={categoryHref(category)}>
                <span className="category-directory__name">{category}</span>
                <span className="meta">{count} {plural(count, 'video')}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
