import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { RECOGNIZED_RULE_IDS } from '../core/index';
import { AccountingWorkbench } from './AccountingWorkbench';
import { App } from './App';
import { GuidedExperience } from './workbench/GuidedExperience';
import { getInitialWorkbenchKind } from './initial-workbench';
import { AltTextLandingShell } from './pages/AltTextLandingShell';
import { CsvViewerLandingShell, SupplierMapperLandingShell } from './pages/CsvViewerLandingShell';
import { DiffLandingShell } from './pages/DiffLandingShell';
import { MergeLandingShell } from './pages/MergeLandingShell';
import { QboLandingShell } from './pages/QboLandingShell';
import { SeoLandingShell } from './pages/SeoLandingShell';
import { TemplatesLandingShell } from './pages/TemplatesLandingShell';
import { Utf8LandingShell } from './pages/Utf8LandingShell';
import { RepairSettingsWorkbench } from './RepairSettingsWorkbench';
import { catalogErrors } from './seo/catalog';
import { getClientPage, isSeoLandingPage, isStaticLandingPage, validateRoutes } from './seo/routes';
import type { Page } from './seo/routes';
import { SiteGuidance, SiteHeader, SiteIntro } from './seo/SiteGuidance';
import { PriceDiffWorkbench } from './workbench/PriceDiffWorkbench';
import { SimpleHomeShell } from './workbench/SimpleHomeShell';

export { getClientPage, isSeoLandingPage, LAUNCH_ROUTES, pages, SHOPIFY_PRICE_UPDATE_PATH } from './seo/routes';
export const siteBase = import.meta.env.BASE_URL;

const workbenches = { accounting: AccountingWorkbench, studio: PriceDiffWorkbench, repair: RepairSettingsWorkbench };

export function validateContent() {
  validateRoutes();
  const entries = new Set<string>();
  for (const { code, platform } of catalogErrors) {
    const key = `${platform}:${code}`;
    if (!RECOGNIZED_RULE_IDS.has(code)) throw new Error(`Unrecognized catalog rule ID: ${key}`);
    if (entries.has(key)) throw new Error(`Duplicate catalog rule: ${key}`);
    entries.add(key);
  }
}

function inlineJson(data: object) {
  // Escaping '<' prevents catalog text from closing an inline script element.
  return JSON.stringify(data).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
}

function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(data) }} />;
}

export function renderPage(page: Page, canonical: string, indexable: boolean, alternates: readonly [string, string][] = []) {
  const landing = isSeoLandingPage(page);
  const language = landing ? { inLanguage: page.locale } : {};
  const kind = getInitialWorkbenchKind(page);
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    ...language,
    mainEntity: page.faq.map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };
  const software = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    ...language,
    name: 'ImportMedic',
    description: page.description,
    url: canonical,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };
  return {
    head: renderToStaticMarkup(
      <>
        <title>{page.title}</title>
        <meta name="description" content={page.description} />
        <link rel="canonical" href={canonical} />
        {alternates.map(([language, href]) => <link key={language} rel="alternate" hrefLang={language} href={href} />)}
        {!indexable && <meta name="robots" content="noindex,follow" />}
        <JsonLd data={faq} />
        <JsonLd data={software} />
        {!landing && <script id="page-data" type="application/json" dangerouslySetInnerHTML={{ __html: inlineJson(getClientPage(page)) }} />}
      </>,
    ).replaceAll('<link rel="alternate" hrefLang=', '<link rel="alternate" hreflang='),
    app: landing ? renderToStaticMarkup(isStaticLandingPage(page)
      ? page.tool === 'viewer' ? <CsvViewerLandingShell page={page} />
        : page.tool === 'supplier-mapper' ? <SupplierMapperLandingShell page={page} />
        : page.tool === 'merge-files' ? <MergeLandingShell page={page} />
        : page.tool === 'qbo-preflight' ? <QboLandingShell page={page} />
        : page.tool === 'sheet-diff' ? <DiffLandingShell page={page} />
        : page.tool === 'alt-text-audit' ? <AltTextLandingShell page={page} />
        : page.tool === 'encoding-inspector' ? <Utf8LandingShell page={page} /> : <TemplatesLandingShell page={page} />
      : <SeoLandingShell page={page} />)
      : page.path === '/'
        ? renderToString(<SimpleHomeShell page={page} faqItems={page.faq} />)
        : renderToString(<App guided={GuidedExperience} page={page} workbench={workbenches[kind!]} staticContent={{
          header: <SiteHeader page={page} />,
          intro: <SiteIntro page={page} />,
          guidance: <SiteGuidance page={page} />,
        }} />),
  };
}
