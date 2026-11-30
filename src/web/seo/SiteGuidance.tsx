import { HomeExtras } from '../components/HomeExtras';
import { mountSitePath } from './base-path.mjs';
import { platformNavLinks, SHOPIFY_PRICE_UPDATE_PATH } from './navigation';
import type { WorkbenchPage } from './routes';

const reviewLabels = {
  auto: 'Automatic formatting',
  conditional: 'Check the input and settings',
  manual: 'Manual review',
};

export function SiteHeader({ page }: { page: WorkbenchPage }) {
  return (
    <>
      <a className="site-brand" href={mountSitePath('/', import.meta.env.BASE_URL)} aria-label="ImportMedic">ImportMedic</a>
      <nav className="site-nav" aria-label="CSV fixers">
        {Object.values(platformNavLinks).map(({ path, label }) => (
          <a href={mountSitePath(path, import.meta.env.BASE_URL)} key={path} aria-current={page.path === path ? 'page' : undefined}>{label}</a>
        ))}
      </nav>
    </>
  );
}

export function SiteIntro({ page }: { page: WorkbenchPage }) {
  return (
    <>
      <h1>{page.path === '/' ? 'Fix CSV import errors' : page.heading}</h1>
      <p>{page.path === SHOPIFY_PRICE_UPDATE_PATH
        ? 'Check price changes before you import. Keep an undo file. Your files stay on this device.'
        : page.guide ? 'Fix and check store and accounting files. Everything runs on this device.' : page.description}</p>
    </>
  );
}

export function SiteGuidance({ page, externalModal = true }: { page: WorkbenchPage; externalModal?: boolean }) {
  const sources = new Map(page.examples.flatMap((example) => (
    example.sources.map(({ url, title }) => [url, title] as const)
  )));
  const guidanceSections = (
    <>
      <section aria-labelledby="examples-heading">
        <h2 id="examples-heading">CSV repair examples</h2>
        <table className="site-example-table" aria-labelledby="examples-heading">
          <thead>
            <tr><th scope="col">Before</th><th scope="col">After or action</th></tr>
          </thead>
          {page.examples.map((example) => {
            const path = `/fix/${example.slug}`;
            return (
              <tbody key={`${example.platform}:${example.code}`}>
                <tr>
                  <th scope="rowgroup" colSpan={2}>
                    {example.slug && path !== page.path ? <a href={mountSitePath(path, import.meta.env.BASE_URL)}>{example.title}</a> : example.title}
                    <p>{example.trigger}</p>
                    <p>{reviewLabels[example.fixMode]}</p>
                  </th>
                </tr>
                <tr><td><code>{example.before}</code></td><td><code>{example.after}</code></td></tr>
              </tbody>
            );
          })}
        </table>
      </section>
      <section className="site-faq" aria-labelledby="faq-heading">
        <h2 id="faq-heading">Frequently asked questions</h2>
        {page.faq.map(({ question, answer }) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      <section aria-labelledby="references-heading">
        <h2 id="references-heading">Import documentation and reports</h2>
        <ul>
          {[...sources].map(([url, title]) => <li key={url}><a href={url}>{title}</a></li>)}
        </ul>
      </section>
    </>
  );

  if (page.path === '/') {
    return (
      <>
        <HomeExtras externalModal={externalModal} />
        <div className="site-guidance-card">{guidanceSections}</div>
      </>
    );
  }
  return guidanceSections;
}
