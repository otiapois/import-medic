import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './App';
import { unmountSitePath } from './seo/base-path.mjs';
import { getPage } from './seo/routes';
import './styles.css';

const root = document.getElementById('root')!;
const pathname = unmountSitePath(window.location.pathname, import.meta.env.BASE_URL);

if (import.meta.env.DEV) {
  const page = getPage(pathname);
  document.title = page.title;
  createRoot(root).render(<App page={page} />);
} else {
  // Use the route that produced the HTML, including when a static host serves its root fallback.
  const page = getPage(root.dataset.route ?? pathname);
  hydrateRoot(root, <App page={page} />);
}
