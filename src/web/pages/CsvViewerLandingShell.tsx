import type { ReactNode } from 'react';
import { mountSitePath } from '../seo/base-path.mjs';
import { CSV_VIEWER_DEMO_HASH } from '../seo/demo-intent';
import {
  CSV_VIEWER_PATH,
  landingNavLinks,
  SHOPIFY_PRICE_UPDATE_PATH,
  SUPPLIER_MAPPER_LANDING_PATH,
  SUPPLIER_MAPPER_PATH,
  TEMPLATES_LANDING_PATH,
  UTF8_LANDING_PATH,
} from '../seo/navigation';
import type { CsvViewerPage, StaticLandingPage, SupplierMapperLandingPage } from '../seo/static-landings';

function Ltr({ children }: { children: string }) {
  return <bdi dir="ltr" className="ltr-token">{children}</bdi>;
}

function StaticLandingShell({
  page,
  action,
  eyebrow,
  platformPill,
  secondaryAction,
  ctaNote,
  trustItems,
  children,
}: {
  page: StaticLandingPage;
  action: string;
  eyebrow: ReactNode;
  platformPill: string;
  secondaryAction: { href: string; label: string };
  ctaNote: ReactNode;
  trustItems: readonly { title: string; body: ReactNode }[];
  children?: ReactNode;
}) {
  const base = import.meta.env.BASE_URL;
  const arabic = page.locale === 'ar';
  const other = arabic ? 'en' : 'ar';
  const homeHref = mountSitePath('/', base);
  const studioHref = mountSitePath(SHOPIFY_PRICE_UPDATE_PATH, base);
  const sallaHref = mountSitePath(arabic ? `/ar${landingNavLinks.sallaZid.path}` : landingNavLinks.sallaZid.path, base);
  const viewerHref = mountSitePath(CSV_VIEWER_PATH, base);
  const supplierHref = mountSitePath(SUPPLIER_MAPPER_LANDING_PATH, base);

  return (
    <>
      <header className="site-header seo-header">
        <div className="site-header-inner seo-header-inner">
          <a className="site-brand" href={homeHref} aria-label="ImportMedic">
            <bdi dir="ltr">ImportMedic</bdi>
          </a>
          <nav className="seo-nav" aria-label={arabic ? 'روابط ImportMedic' : 'ImportMedic navigation'}>
            <a href={homeHref}>{arabic ? 'مصلّح CSV الرئيسي' : 'CSV Repair'}</a>
            <a href={studioHref}>{arabic ? 'تحديث الأسعار' : 'Price Studio'}</a>
            <a href={sallaHref}>{arabic ? 'فحص سلة وزد' : 'Salla & Zid Fix'}</a>
          </nav>
          {page.alternates && (
            <span className="seo-lang-switch">
              <a href={mountSitePath(page.alternates[other], base)} lang={other} hrefLang={other}>
                {arabic ? 'English' : 'العربية'}
              </a>
            </span>
          )}
        </div>
      </header>

      <main className="seo-landing">
        <div className="seo-hero-meta">
          <span className="seo-eyebrow">{eyebrow}</span>
          <span className="seo-platform-pill">{platformPill}</span>
        </div>

        <h1>{page.heading}</h1>
        <p className="seo-lead">{page.description}</p>

        <div className="seo-cta-bar">
          <a className="button button-primary seo-cta-primary" href={mountSitePath(action, base)}>
            {page.actionLabel}
          </a>
          <a className="button button-secondary seo-cta-secondary" href={secondaryAction.href}>
            {secondaryAction.label}
          </a>
        </div>

        <div className="seo-cta-note">{ctaNote}</div>

        <ul className="seo-trust-strip" aria-label={arabic ? 'ضمانات الفحص المحلي' : 'Browser-local guarantees'}>
          {trustItems.map(item => (
            <li key={item.title}>
              <strong>{item.title}</strong>
              <span>{item.body}</span>
            </li>
          ))}
        </ul>

        {children}

        <section className="seo-faq" aria-labelledby="faq-heading">
          <h2 id="faq-heading">{arabic ? 'أسئلة شائعة' : 'Frequently asked questions'}</h2>
          {page.faq.map(({ question, answer }) => (
            <details key={question}><summary>{question}</summary><p>{answer}</p></details>
          ))}
        </section>

        <section className="seo-related" aria-labelledby="related-heading">
          <h2 id="related-heading">{arabic ? 'متابعة العمل في ImportMedic' : 'Continue in ImportMedic'}</h2>
          <div className="seo-related-links">
            <a href={homeHref}>
              <strong>{arabic ? 'مصلّح CSV للمتاجر والمحاسبة' : 'Core CSV Repair Workbench'}</strong>
              <span>{arabic ? 'إصلاح شوبيفاي وكويك بوكس وسترايب محليًا' : 'Repair Shopify, QuickBooks, Stripe & Xero CSVs locally'}</span>
            </a>
            <a href={sallaHref}>
              <strong>{arabic ? 'دليل فحص CSV لسلة وزد' : 'Salla & Zid CSV Pre-Flight'}</strong>
              <span>{arabic ? 'فحص ترميز العربية والأصفار البادئة وإخراج أجزاء CSV أقل من 5 MB' : 'Arabic UTF-8 BOM, leading-zero SKUs & CSV output parts under 5 MB'}</span>
            </a>
            <a href={page.tool === 'viewer' ? supplierHref : viewerHref}>
              <strong>
                {page.tool === 'viewer'
                  ? 'Supplier CSV Mapping Guide'
                  : (arabic ? 'عارض وفاحص CSV المحلي (EN)' : 'Local CSV Viewer & Validator')}
              </strong>
              <span>
                {page.tool === 'viewer'
                  ? 'Map 1688, factory & distributor columns to Salla, Zid & Shopify'
                  : (arabic
                    ? 'معاينة فورية وفحص ترميز Windows-1252 والأصفار البادئة'
                    : 'Inspect raw CSV encoding & leading zeros without uploading')}
              </span>
            </a>
            <a href={mountSitePath(page.tool === 'viewer' ? UTF8_LANDING_PATH : TEMPLATES_LANDING_PATH, base)}>
              <strong>{page.tool === 'viewer' ? 'CSV vs CSV UTF-8 BOM converter'
                : arabic ? 'قوالب ملفات CSV للمتاجر (EN)' : 'Store CSV Starter Templates'}</strong>
              <span>{page.tool === 'viewer' ? 'Inspect the source encoding and convert the CSV locally'
                : arabic ? 'قوالب لسلة وزد وشوبيفاي ووكومرس' : 'Shopify, Salla, Zid and WooCommerce templates'}</span>
            </a>
          </div>
        </section>
      </main>

      <footer className="site-footer seo-footer">
        <span>
          <bdi dir="ltr">ImportMedic</bdi> · {arabic ? 'أدوات فحص ومطابقة CSV محليًا داخل المتصفح' : 'Browser-local CSV pre-flight & supplier mapping'}
        </span>
        <div className="seo-footer-links">
          <a href={homeHref}>{arabic ? 'الصفحة الرئيسية' : 'Home workbench'}</a>
          <a href={studioHref}>{arabic ? 'استوديو الأسعار' : 'Price Studio'}</a>
        </div>
      </footer>
    </>
  );
}

export function CsvViewerLandingShell({ page }: { page: CsvViewerPage }) {
  const base = import.meta.env.BASE_URL;
  return (
    <StaticLandingShell
      page={page}
      action={'/' + CSV_VIEWER_DEMO_HASH}
      eyebrow={<>100% Browser-Local Viewer &amp; Validator · <Ltr>connect-src &apos;none&apos;</Ltr> · Zero Uploads</>}
      platformPill="Shopify · Salla · Zid · Accounting"
      secondaryAction={{ href: mountSitePath('/', base), label: 'Open CSV Repair with your file' }}
      ctaNote={
        <>
          Launches the interactive workbench immediately with a synthetic <Ltr>Windows-1252 / CRLF</Ltr> catalog so you
          can inspect <Ltr>SKU 00123</Ltr> and <Ltr>Café Tray</Ltr> side-by-side before downloading clean <Ltr>UTF-8</Ltr>.
        </>
      }
      trustItems={[
        {
          title: 'Zero server uploads',
          body: <>Enforced <Ltr>connect-src &apos;none&apos;</Ltr> — sensitive SKU and price files never leave this tab</>,
        },
        {
          title: 'Leading-zero protection',
          body: <>Keeps text identifiers like <Ltr>00123</Ltr> intact instead of letting Excel coerce them to <Ltr>123</Ltr></>,
        },
        {
          title: 'Store-grade validation',
          body: <>Goes beyond plain viewing with Shopify, Salla, Zid, QuickBooks &amp; Stripe schema checks</>,
        },
      ]}
    >
      <section className="seo-benchmark" aria-labelledby="viewer-diff-heading">
        <div className="seo-section-head">
          <span className="seo-proof-tag">Why Store Teams Skip Generic Online CSV Viewers</span>
          <h2 id="viewer-diff-heading">Inspect raw CSV traps before your store importer silently corrupts them</h2>
        </div>

        <div className="seo-proof-grid">
          <article className="seo-proof-card seo-proof-risk">
            <div className="seo-proof-card-top">
              <h3>Generic Free Online CSV Viewers</h3>
              <span className="seo-badge seo-badge-risk">Upload + Silent Drift</span>
            </div>
            <p>
              Most browser viewers upload your catalog to a third-party server, display broken characters like{' '}
              <Ltr>CafÃ© Tray</Ltr> without fixing encoding, and ignore store rules like duplicate <Ltr>SKU</Ltr> rows or
              stripped leading zeros (<Ltr>00123 → 123</Ltr>).
            </p>
            <dl className="seo-proof-facts">
              <div>
                <dt>Encoding trap</dt>
                <dd><Ltr>Windows-1252 → CafÃ©</Ltr></dd>
              </div>
              <div>
                <dt>Identifier loss</dt>
                <dd><Ltr>00123 → 123</Ltr></dd>
              </div>
            </dl>
          </article>

          <article className="seo-proof-card seo-proof-safe">
            <div className="seo-proof-card-top">
              <h3>ImportMedic Viewer &amp; Pre-Flight</h3>
              <span className="seo-badge seo-badge-safe">Local Verify &amp; Repair</span>
            </div>
            <p>
              Reads your CSV locally with <Ltr>0 B</Ltr> network transfer, detects <Ltr>Windows-1252 / CRLF</Ltr>{' '}
              automatically, preserves <Ltr>00123</Ltr> as exact text, and runs full store-schema pre-flight before
              exporting clean <Ltr>UTF-8</Ltr>.
            </p>
            <dl className="seo-proof-facts">
              <div>
                <dt>Clean UTF-8 output</dt>
                <dd><Ltr>Café Tray · LF</Ltr></dd>
              </div>
              <div>
                <dt>Exact SKU kept</dt>
                <dd><Ltr>00123</Ltr> verified</dd>
              </div>
            </dl>
          </article>
        </div>
      </section>

      <section className="seo-checks" aria-labelledby="viewer-sample-heading">
        <h2 id="viewer-sample-heading">Live before / after preview included in the one-click sample</h2>
        <div className="seo-mapping-grid">
          <div className="seo-map-row">
            <span className="seo-map-source"><Ltr>Encoding</Ltr> <Ltr>Windows-1252 / CRLF</Ltr></span>
            <span className="seo-map-badge seo-map-badge-teal">Auto-Fixed</span>
            <span className="seo-map-target"><Ltr>UTF-8 / LF</Ltr> · <Ltr>Café Tray</Ltr></span>
          </div>
          <div className="seo-map-row">
            <span className="seo-map-source"><Ltr>Variant SKU</Ltr> <Ltr>00123</Ltr></span>
            <span className="seo-map-badge seo-map-badge-green">Text Guarded</span>
            <span className="seo-map-target"><Ltr>00123</Ltr> preserved in preview &amp; export</span>
          </div>
        </div>
      </section>
    </StaticLandingShell>
  );
}

export function SupplierMapperLandingShell({ page }: { page: SupplierMapperLandingPage }) {
  const base = import.meta.env.BASE_URL;
  const arabic = page.locale === 'ar';
  const sallaHref = mountSitePath(arabic ? `/ar${landingNavLinks.sallaZid.path}` : landingNavLinks.sallaZid.path, base);

  return (
    <StaticLandingShell
      page={page}
      action={SUPPLIER_MAPPER_PATH}
      eyebrow={
        arabic ? (
          <>ملفات <Ltr>1688</Ltr> والمصانع ← سلة · زد · شوبيفاي · محلي <Ltr>100%</Ltr></>
        ) : (
          <>1688 · Factory · Distributor CSV/XLSX → Salla · Zid · Shopify · 100% Browser-Local</>
        )
      }
      platformPill={arabic ? 'سلة v1 · زد v1 · شوبيفاي' : 'Salla v1 · Zid v1 · Shopify'}
      secondaryAction={{
        href: sallaHref,
        label: arabic ? 'دليل فحص CSV لسلة وزد' : 'Salla & Zid CSV pre-flight guide',
      }}
      ctaNote={
        arabic ? (
          <>
            افتح أداة المطابقة باللغة الإنجليزية وجرّب عيّنة <Ltr>1688 → Salla</Ltr> المكوّنة من <Ltr>10</Ltr> صفوف
            بنقرة واحدة: تحويل <Ltr>货号 → SKU</Ltr> وحساب <Ltr>CNY → SAR</Ltr> دون اتصال مع حفظ الرمز <Ltr>00881</Ltr>.
          </>
        ) : (
          <>
            Open the browser-local mapper and launch the 1-click 10-row <Ltr>1688 → Salla</Ltr> demo: auto-maps{' '}
            <Ltr>货号 → SKU</Ltr>, runs offline <Ltr>CNY → SAR</Ltr> pricing, and keeps <Ltr>00881</Ltr> &amp; Arabic UTF-8 BOM intact.
          </>
        )
      }
      trustItems={
        arabic
          ? [
              {
                title: 'مطابقة صينية وعربية وإنجليزية',
                body: <>يتعرف تلقائيًا على <Ltr>货号</Ltr> و<Ltr>Item Code</Ltr> و<strong>رمز المنتج</strong> دون تخمين صامت</>,
              },
              {
                title: 'تحويل عملات دون اتصال 100%',
                body: <>حساب دقيق بالسنت الصحيح من <Ltr>CNY/USD/EUR</Ltr> إلى <Ltr>SAR/AED/USD</Ltr> بلا استدعاءات شبكة</>,
              },
              {
                title: 'حفظ 00881 وترميز UTF-8 BOM',
                body: <>يحمي الأصفار البادئة مثل <Ltr>00881</Ltr> ويُزيل تكرار الخيارات والوسوم تلقائيًا</>,
              },
            ]
          : [
              {
                title: 'Chinese, Arabic & English headers',
                body: <>Auto-detects <Ltr>货号</Ltr>, <Ltr>Item Code</Ltr>, and <span lang="ar" dir="rtl">رمز المنتج</span>; holds unknown columns</>,
              },
              {
                title: '100% offline currency math',
                body: <>Exact integer-cent conversion (<Ltr>CNY/USD/EUR → SAR/AED/USD</Ltr>) with zero live FX calls</>,
              },
              {
                title: 'Leading-zero & UTF-8 BOM safety',
                body: <>Preserves <Ltr>00881</Ltr>, bilingual Arabic titles, and idempotently deduplicates variants/tags</>,
              },
            ]
      }
    >
      <section className="seo-benchmark" aria-labelledby="mapping-preview-heading">
        <div className="seo-section-head">
          <span className="seo-proof-tag">
            {arabic ? 'معاينة مطابقة حقيقية · عيّنة 1688 إلى سلة' : 'Live 1688 → Salla Mapping Preview · Zero Silent Guessing'}
          </span>
          <h2 id="mapping-preview-heading">
            {arabic
              ? 'كيف تتحوّل أعمدة ملف المورد إلى ملف منتجات جاهز للاستيراد في سلة وزد؟'
              : 'How messy supplier columns become a validated Salla, Zid, or Shopify CSV'}
          </h2>
        </div>

        <div className="seo-mapping-grid">
          <div className="seo-map-row">
            <span className="seo-map-source">
              <Ltr>货号</Ltr> · <Ltr>00881</Ltr>
            </span>
            <span className="seo-map-badge seo-map-badge-teal">
              {arabic ? 'تطابق تلقائي (Alias)' : 'Auto-Alias'}
            </span>
            <span className="seo-map-target">
              <Ltr>SKU</Ltr> → <Ltr>00881</Ltr> ({arabic ? 'الأصفار البادئة محفوظة' : 'leading zeros intact'})
            </span>
          </div>

          <div className="seo-map-row">
            <span className="seo-map-source">
              <Ltr>品名</Ltr> · {arabic ? 'زجاجة ماء معزولة' : <span lang="ar" dir="rtl">زجاجة ماء معزولة</span>}
            </span>
            <span className="seo-map-badge seo-map-badge-teal">
              {arabic ? 'تطابق تلقائي (Alias)' : 'Auto-Alias'}
            </span>
            <span className="seo-map-target">
              <Ltr>Product Name</Ltr> · <Ltr>UTF-8 BOM</Ltr>
            </span>
          </div>

          <div className="seo-map-row">
            <span className="seo-map-source">
              <Ltr>单价</Ltr> · <Ltr>12.50 CNY</Ltr>
            </span>
            <span className="seo-map-badge seo-map-badge-green">
              {arabic ? 'حساب محلي × 0.52 × 2' : 'Offline × 0.52 × 2'}
            </span>
            <span className="seo-map-target">
              <Ltr>Price</Ltr> → <Ltr>13.00 SAR</Ltr>
            </span>
          </div>

          <div className="seo-map-row">
            <span className="seo-map-source">
              <Ltr>规格</Ltr> · {arabic ? 'أزرق Blue، أزرق Blue' : 'أزرق Blue， أزرق Blue'}
            </span>
            <span className="seo-map-badge seo-map-badge-green">
              {arabic ? 'إزالة التكرار' : 'Deduped'}
            </span>
            <span className="seo-map-target">
              <Ltr>Variant</Ltr> → {arabic ? 'أزرق Blue' : 'أزرق Blue'}
            </span>
          </div>

          <div className="seo-map-row seo-map-row-amber">
            <span className="seo-map-source">
              {arabic ? <>عمود غير معروف (<Ltr>Custom Note</Ltr>)</> : <>Unknown column (<Ltr>Custom Note</Ltr>)</>}
            </span>
            <span className="seo-map-badge seo-map-badge-amber">
              {arabic ? 'اختر يدويًا — بلا تخمين' : 'Pick Manually — Never Guessed'}
            </span>
            <span className="seo-map-target">
              {arabic ? 'يوقف التصدير حتى تؤكد الربط أو الاستبعاد' : 'Holds export until mapped or explicitly excluded'}
            </span>
          </div>
        </div>

        <p className="seo-proof-footnote">
          {arabic
            ? 'جميع الأرقام الظاهرة مأخوذة مباشرة من عيّنة 1688 الاصطناعية المدمجة (10 صفوف)؛ يعمل التحويل بالكامل داخل المتصفح بسياسة connect-src \'none\'.'
            : 'Values above match the built-in 10-row synthetic 1688→Salla demo exactly; all math and CSV generation run locally under connect-src \'none\'.'}
        </p>
      </section>

      <section className="seo-checks" aria-labelledby="supplier-checks-heading">
        <h2 id="supplier-checks-heading">
          {arabic
            ? 'لماذا يعتمد تجار الدروبشيبينغ والمستوردون على مطابقة ImportMedic المحلية؟'
            : 'Built for cross-border merchants importing supplier sheets to MENA & global stores'}
        </h2>
        <div className="seo-check-grid">
          <article className="seo-check-card">
            <h3>{arabic ? 'تحديد واضح لثقة كل عمود' : 'Color-coded mapping confidence'}</h3>
            <p>
              {arabic ? (
                <>يميّز بين التطابق الحرفي والتطابق متعدد اللغات (<Ltr>货号 / رمز المنتج / Item Code</Ltr>) ويوقف الأعمدة المجهولة ذات البيانات حتى تختار مصيرها بنفسك.</>
              ) : (
                <>Separates exact matches, multilingual aliases (<Ltr>货号 / رمز المنتج / Item Code</Ltr>), and populated unknown columns that must be confirmed manually.</>
              )}
            </p>
          </article>
          <article className="seo-check-card">
            <h3>{arabic ? 'تسعير وتقريب بالريال والدرهم والدولار' : 'Integer-cent FX, markup & rounding'}</h3>
            <p>
              {arabic ? (
                <>يدعم معامل السعر أو هامش الربح المستهدف وتقريب <Ltr>.95</Ltr> و<Ltr>.99</Ltr> وأقرب ريال صحيح (<Ltr>SAR</Ltr>) بحساب دقيق خالٍ من أخطاء الفاصلة العائمة.</>
              ) : (
                <>Supports multiplier or target-margin rules plus <Ltr>.95</Ltr>, <Ltr>.99</Ltr>, and nearest-whole <Ltr>SAR</Ltr> endings using exact integer-cent arithmetic.</>
              )}
            </p>
          </article>
          <article className="seo-check-card">
            <h3>{arabic ? 'حماية ملفات Excel متعددة الأوراق' : 'Safe multi-sheet XLSX selection'}</h3>
            <p>
              {arabic ? (
                <>يرفض التخمين الصامت لأوراق <Ltr>.xlsx</Ltr> المخفية ويطلب تحديد الورقة المرئية الدقيقة قبل بناء ملف الكتالوج.</>
              ) : (
                <>Never guesses hidden <Ltr>.xlsx</Ltr> tabs — prompts you to pick the exact visible pricebook worksheet before mapping.</>
              )}
            </p>
          </article>
          <article className="seo-check-card">
            <h3>{arabic ? 'ملف CSV جاهز + تقرير تدقيق SHA-256' : 'Ready UTF-8 BOM CSV + Audit JSON'}</h3>
            <p>
              {arabic ? (
                <>يُعيد قراءة الملف المُخرَج للتحقق من صحته عبر فاحص سلة وزد وشوبيفاي قبل تنزيل ملف <Ltr>CSV</Ltr> وتقرير <Ltr>JSON</Ltr> الموثّق بالبصمة.</>
              ) : (
                <>Re-parses and validates every exported row through the target store scanner before unlocking the <Ltr>UTF-8 BOM CSV</Ltr> and <Ltr>SHA-256</Ltr> audit log.</>
              )}
            </p>
          </article>
        </div>
      </section>
    </StaticLandingShell>
  );
}
