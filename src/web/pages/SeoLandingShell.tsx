import { mountSitePath } from '../seo/base-path.mjs';
import { guidedDemoPath } from '../seo/demo-intent';
import type { SeoLandingPage } from '../seo/landing-pages';
import { landingNavLinks, SHOPIFY_PRICE_UPDATE_PATH } from '../seo/navigation';

function Ltr({ children }: { children: string }) {
  return <bdi dir="ltr" className="ltr-token">{children}</bdi>;
}

export function SeoLandingShell({ page }: { page: SeoLandingPage }) {
  const arabic = page.locale === 'ar';
  const salla = page.action === 'salla-zid';
  const otherLocale = arabic ? 'en' : 'ar';
  const base = import.meta.env.BASE_URL;
  const homeHref = mountSitePath('/', base);
  const studioHref = mountSitePath(SHOPIFY_PRICE_UPDATE_PATH, base);
  const demoHref = mountSitePath(guidedDemoPath(page.action), base);
  const workbenchHref = salla ? mountSitePath(`${SHOPIFY_PRICE_UPDATE_PATH}#task=salla-zid`, base) : homeHref;
  const peerBasePath = salla ? landingNavLinks.shopifyWooCommerce.path : landingNavLinks.sallaZid.path;
  const peerHref = mountSitePath(arabic ? `/ar${peerBasePath}` : peerBasePath, base);
  const peerLabel = arabic
    ? (salla ? 'إصلاح CSV لشوبيفاي وووكومرس' : 'فحص CSV لسلة وزد')
    : (salla ? 'Shopify & WooCommerce CSV repair' : 'Salla & Zid CSV import fix');

  return (
    <>
      <header className="site-header seo-header">
        <div className="site-header-inner seo-header-inner">
          <a className="site-brand" href={homeHref} aria-label="ImportMedic">
            <bdi dir="ltr">ImportMedic</bdi>
          </a>
          <nav className="seo-nav" aria-label={arabic ? 'روابط أدوات ImportMedic' : 'ImportMedic navigation'}>
            <a href={homeHref}>{arabic ? 'مصلّح CSV الرئيسي' : 'CSV Repair'}</a>
            <a href={studioHref}>{arabic ? 'تحديث الأسعار الآمن' : 'Price Update Studio'}</a>
            <a href={peerHref}>{peerLabel}</a>
          </nav>
          <span className="seo-lang-switch">
            <a
              href={mountSitePath(page.alternates[otherLocale], base)}
              lang={otherLocale}
              hrefLang={otherLocale}
            >
              {arabic ? 'English' : 'العربية'}
            </a>
          </span>
        </div>
      </header>

      <main className="seo-landing">
        <div className="seo-hero-meta">
          <span className="seo-eyebrow">
            {arabic ? (
              <>فحص محلي <Ltr>100%</Ltr> في المتصفح · صفر رفع للملفات · بدون تسجيل</>
            ) : (
              <>100% Browser-Local Preflight · Zero File Uploads · No Sign-Up</>
            )}
          </span>
          <span className="seo-platform-pill">
            {salla
              ? (arabic ? 'سلة · زد' : 'Salla · Zid')
              : (arabic ? 'شوبيفاي · ووكومرس' : 'Shopify · WooCommerce')}
          </span>
        </div>

        <h1>{page.heading}</h1>
        <p className="seo-lead">{page.description}</p>

        <div className="seo-cta-bar">
          <a className="button button-primary seo-cta-primary" href={demoHref}>
            {page.actionLabel}
          </a>
          <a className="button button-secondary seo-cta-secondary" href={workbenchHref}>
            {arabic ? 'افتح أداة الفحص لملفك' : 'Open workbench with your file'}
          </a>
        </div>

        <div className="seo-cta-note">
          {arabic ? (
            salla ? (
              <>
                يفتح الملف التجريبي أداة الفحص باللغة الإنجليزية مباشرةً، ويفحص <Ltr>10</Ltr> صفوف واقعية مع حماية{' '}
                <Ltr>UTF-8 BOM</Ltr> وحفظ الأصفار البادئة مثل <Ltr>00123</Ltr> وإنشاء أجزاء CSV أقل من <Ltr>5 MB</Ltr>
              </>
            ) : (
              <>
                يفتح المثال أداة الإصلاح باللغة الإنجليزية محليًا دون رفع بيانات، ويكشف رموز <Ltr>SKU</Ltr> المكررة
                وأخطاء <Ltr>UTF-8</Ltr> والأسعار الفارغة مثل <Ltr>$0.00</Ltr> قبل الاستيراد
              </>
            )
          ) : (
            salla ? (
              <>
                Launches the browser-local Salla &amp; Zid pre-flight immediately with a 10-row trap sample,{' '}
                <Ltr>UTF-8 BOM</Ltr> Arabic protection, leading-zero <Ltr>00123</Ltr> guards, and CSV output parts under <Ltr>5 MB</Ltr>.
              </>
            ) : (
              <>
                Launches the browser-local repair engine immediately with a synthetic catalog, catching duplicate{' '}
                <Ltr>SKU</Ltr> rows, <Ltr>UTF-8</Ltr> corruption, and blank <Ltr>$0.00</Ltr> traps before upload.
              </>
            )
          )}
        </div>

        <ul className="seo-trust-strip" aria-label={arabic ? 'ضمانات الفحص المحلي' : 'Browser-local guarantees'}>
          <li>
            <strong>{arabic ? 'صفر طلبات خارجية' : 'Zero outbound requests'}</strong>
            <span>
              {arabic ? (
                <>يعمل بالكامل على جهازك بسياسة <Ltr>connect-src &apos;none&apos;</Ltr></>
              ) : (
                <>Runs strictly on-device under <Ltr>connect-src &apos;none&apos;</Ltr></>
              )}
            </span>
          </li>
          <li>
            <strong>{arabic ? 'حماية الأرقام والترميز العربي' : 'Exact SKU & Arabic encoding'}</strong>
            <span>
              {arabic ? (
                <>يحفظ <Ltr>UTF-8</Ltr> والأصفار البادئة <Ltr>00123</Ltr> دون تخمين صامت</>
              ) : (
                <>Preserves <Ltr>UTF-8</Ltr> text and leading-zero SKUs like <Ltr>00123</Ltr></>
              )}
            </span>
          </li>
          <li>
            <strong>{arabic ? 'ملف تراجع وتدقيق فوري' : 'Verified rollback & custody'}</strong>
            <span>
              {arabic ? (
                <>ينشئ ملف تراجع <Ltr>CSV</Ltr> وبصمات <Ltr>SHA-256</Ltr> قابلة للمراجعة</>
              ) : (
                <>Generates matched rollback <Ltr>CSV</Ltr> and <Ltr>SHA-256</Ltr> custody hashes</>
              )}
            </span>
          </li>
        </ul>

        <section className="seo-benchmark" aria-labelledby="benchmark-heading">
          <div className="seo-section-head">
            <span className="seo-proof-tag">
              {arabic ? 'اختبار متجر حقيقي موثّق · شوبيفاي' : 'Verified Store Benchmark · Phase 2A Shopify Dev Store'}
            </span>
            <h2 id="benchmark-heading">
              {arabic
                ? 'لماذا لا تكفي معاينة الاستيراد الافتراضية قبل رفع ملف CSV؟'
                : 'Why native store CSV previews miss silent catalog corruption'}
            </h2>
          </div>

          <div className="seo-proof-grid">
            <article className="seo-proof-card seo-proof-risk">
              <div className="seo-proof-card-top">
                <h3>{arabic ? 'الاستيراد الافتراضي في المتجر' : 'Native Shopify CSV Importer'}</h3>
                <span className="seo-badge seo-badge-risk">
                  {arabic ? <>أظهر <Ltr>0 errors</Ltr></> : <>Showed <Ltr>0 errors</Ltr></>}
                </span>
              </div>
              <p>
                {arabic ? (
                  <>
                    في اختبارنا الفعلي على متجر تطوير شوبيفاي، عرضت شاشة المعاينة <Ltr>0 errors</Ltr> لكنها
                    استوردت رمز <Ltr>SKU</Ltr> المكرر <Ltr>P2A-DUP</Ltr> مرتين بصمت وحوّلت الأسعار الفارغة إلى{' '}
                    <Ltr>$0.00</Ltr> على المتجر.
                  </>
                ) : (
                  <>
                    In our Phase 2A Shopify Dev Store test, native CSV preview displayed <Ltr>0 errors</Ltr> yet
                    silently imported duplicate <Ltr>SKU</Ltr> <Ltr>P2A-DUP</Ltr> twice and turned blank variant prices
                    into live <Ltr>$0.00</Ltr> listings.
                  </>
                )}
              </p>
              <dl className="seo-proof-facts">
                <div>
                  <dt>{arabic ? 'التكرار الصامت' : 'Silent duplicate'}</dt>
                  <dd><Ltr>P2A-DUP × 2</Ltr></dd>
                </div>
                <div>
                  <dt>{arabic ? 'السعر الفارغ' : 'Blank price'}</dt>
                  <dd><Ltr>"" → $0.00</Ltr></dd>
                </div>
              </dl>
            </article>

            <article className="seo-proof-card seo-proof-safe">
              <div className="seo-proof-card-top">
                <h3>{arabic ? 'فحص ImportMedic قبل الرفع' : 'ImportMedic Pre-Flight Check'}</h3>
                <span className="seo-badge seo-badge-safe">
                  {arabic ? 'يوقف الخطأ قبل الرفع' : 'Caught before upload'}
                </span>
              </div>
              <p>
                {arabic ? (
                  <>
                    يوقف رموز <Ltr>SKU</Ltr> المكررة والأسعار الفارغة أو المزخرفة وتشوه ترميز <Ltr>UTF-8</Ltr> وتلف
                    الأصفار البادئة (<Ltr>00123</Ltr>) قبل الرفع، مع قراءة تحقق من <Ltr>47</Ltr> عمودًا وملف تراجع{' '}
                    <Ltr>Rollback CSV</Ltr>.
                  </>
                ) : (
                  <>
                    Catches duplicate <Ltr>SKU</Ltr> rows, blank prices, <Ltr>UTF-8</Ltr> mojibake, and Excel
                    leading-zero corruption (<Ltr>00123</Ltr>) before upload, backed by <Ltr>47</Ltr>-column readback
                    verification and a matched rollback <Ltr>CSV</Ltr>.
                  </>
                )}
              </p>
              <dl className="seo-proof-facts">
                <div>
                  <dt>{arabic ? 'التحقق من الأعمدة' : 'Readback scope'}</dt>
                  <dd>{arabic ? <><Ltr>47</Ltr> عمودًا + تراجع</> : <><Ltr>47</Ltr>-col + rollback</>}</dd>
                </div>
                <div>
                  <dt>{arabic ? 'ملفات التصدير لسلة وزد' : 'Salla / Zid export'}</dt>
                  <dd>{arabic ? <><Ltr>UTF-8 BOM</Ltr> · أجزاء CSV الناتجة أقل من <Ltr>5 MB</Ltr></> : <><Ltr>UTF-8 BOM</Ltr> · CSV output parts under <Ltr>5 MB</Ltr></>}</dd>
                </div>
              </dl>
            </article>
          </div>

          <p className="seo-proof-footnote">
            {arabic
              ? 'ملاحظة واقعية: تستند هذه النتائج إلى اختبار استيراد فعلي أجراه فريق المشروع في بيئة تطوير شوبيفاي (Phase 2A) دون أي تقييمات أو شهادات مختلقة.'
              : 'Factual note: Results come strictly from our own Phase 2A Shopify Dev Store verification test. No invented ratings or customer testimonials.'}
          </p>
        </section>

        <section className="seo-checks" aria-labelledby="checks-heading">
          <h2 id="checks-heading">
            {arabic
              ? (salla ? 'ما الذي يفحصه ImportMedic في ملفات سلة وزد قبل الرفع؟' : 'ما الذي يصلحه ImportMedic في ملفات شوبيفاي وووكومرس؟')
              : (salla ? 'What ImportMedic catches before you upload to Salla or Zid' : 'What ImportMedic catches before you upload to Shopify or WooCommerce')}
          </h2>

          <div className="seo-check-grid">
            {salla ? (
              <>
                <article className="seo-check-card">
                  <h3>{arabic ? 'ترميز العربية وإضافة UTF-8 BOM' : 'Arabic UTF-8 BOM protection'}</h3>
                  <p>
                    {arabic ? (
                      <>يمنع تحوّل أسماء المنتجات العربية إلى رموز مشوّهة في إكسل بملفات <Ltr>UTF-8</Ltr> جاهزة للاستيراد.</>
                    ) : (
                      <>Prevents Arabic product names from breaking into mojibake in Excel by outputting clean <Ltr>UTF-8 BOM</Ltr> files.</>
                    )}
                  </p>
                </article>
                <article className="seo-check-card">
                  <h3>{arabic ? 'كشف رموز SKU المكررة وتلف إكسل' : 'Duplicate SKUs & Excel traps'}</h3>
                  <p>
                    {arabic ? (
                      <>يرصد <Ltr>SKU</Ltr> المكرر والأصفار المحذوفة مثل <Ltr>00123</Ltr> والترميز العلمي <Ltr>4.19E+11</Ltr> وتواريخ المقاسات <Ltr>10-Oct</Ltr>.</>
                    ) : (
                      <>Flags duplicate <Ltr>SKU</Ltr> rows, stripped leading zeros (<Ltr>00123</Ltr>), scientific notation (<Ltr>4.19E+11</Ltr>), and date-corrupted sizes (<Ltr>10-Oct</Ltr>).</>
                    )}
                  </p>
                </article>
                <article className="seo-check-card">
                  <h3>{arabic ? 'توقيف الأسعار الفارغة أو المزخرفة' : 'Zero-guess price safety'}</h3>
                  <p>
                    {arabic ? (
                      <>يوقف القيم الفارغة التي قد تصبح <Ltr>$0.00</Ltr> أو الأسعار المختلطة بالنص مثل <Ltr>299.50 ريال</Ltr> لمراجعتها يدويًا.</>
                    ) : (
                      <>Holds blank prices that could become <Ltr>$0.00</Ltr> and currency-decorated cells like <Ltr>299.50 ريال</Ltr> instead of silently guessing.</>
                    )}
                  </p>
                </article>
                <article className="seo-check-card">
                  <h3>{arabic ? 'تقسيم ملفات التصدير ومقارنة الأسعار' : 'CSV export splitting & price comparison'}</h3>
                  <p>
                    {arabic ? (
                      <>يقسّم الكتالوج الكبير تلقائيًا. حجم أجزاء CSV الناتجة أقل من <Ltr>5 MB</Ltr>، ويمكن تنزيل بطاقة مقارنة الأسعار وملف تراجع <Ltr>CSV</Ltr>.</>
                    ) : (
                      <>Splits large catalogs strictly under <Ltr>5 MB</Ltr> per part and generates a printable price-change fact-check card plus rollback <Ltr>CSV</Ltr>.</>
                    )}
                  </p>
                </article>
              </>
            ) : (
              <>
                <article className="seo-check-card">
                  <h3>{arabic ? 'منع تكرار SKU وتحويل الفارغ إلى $0.00' : 'Stop duplicate SKUs & $0.00 traps'}</h3>
                  <p>
                    {arabic ? (
                      <>يكشف رموز <Ltr>SKU</Ltr> المكررة والأسعار الفارغة أو غير الرقمية قبل أن يقبلها متجرك بصمت.</>
                    ) : (
                      <>Flags duplicate <Ltr>SKU</Ltr> rows and blank or malformed prices before a store importer silently accepts them.</>
                    )}
                  </p>
                </article>
                <article className="seo-check-card">
                  <h3>{arabic ? 'إصلاح UTF-8 والعناوين وصيغ إكسل' : 'UTF-8, header & formula repair'}</h3>
                  <p>
                    {arabic ? (
                      <>يعالج تشوه <Ltr>UTF-8</Ltr> وأسطر الملف المختلطة ويحمي الخلايا من حقن صيغ إكسل الخطرة.</>
                    ) : (
                      <>Fixes broken <Ltr>UTF-8</Ltr> encoding, normalizes Shopify headers, and guards formula-prefixed spreadsheet cells.</>
                    )}
                  </p>
                </article>
                <article className="seo-check-card">
                  <h3>{arabic ? 'حفظ الأصفار البادئة وهوية الخيارات' : 'Preserve leading-zero SKUs'}</h3>
                  <p>
                    {arabic ? (
                      <>يحافظ على رموز مثل <Ltr>00123</Ltr> وروابط المنتج الأب مع خياراته في شوبيفاي وووكومرس.</>
                    ) : (
                      <>Keeps text SKUs like <Ltr>00123</Ltr> intact alongside full parent-variant handles and WooCommerce IDs.</>
                    )}
                  </p>
                </article>
                <article className="seo-check-card">
                  <h3>{arabic ? 'تحديث محدود النطاق مع ملف تراجع' : 'Scoped update + rollback pair'}</h3>
                  <p>
                    {arabic ? (
                      <>يصدّر التعديلات اللازمة فقط مع قراءة تحقق من <Ltr>47</Ltr> عمودًا وملف تراجع وتقرير <Ltr>HTML</Ltr> غير متصل بالإنترنت.</>
                    ) : (
                      <>Exports scoped price updates with <Ltr>47</Ltr>-column readback, matched rollback <Ltr>CSV</Ltr>, and an offline diagnostic <Ltr>HTML</Ltr> sheet.</>
                    )}
                  </p>
                </article>
              </>
            )}
          </div>
        </section>

        <section className="seo-faq" aria-labelledby="faq-heading">
          <h2 id="faq-heading">{arabic ? 'أسئلة شائعة' : 'Frequently asked questions'}</h2>
          {page.faq.map(({ question, answer }) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>

        <section className="seo-related" aria-labelledby="related-heading">
          <h2 id="related-heading">{arabic ? 'متابعة العمل في ImportMedic' : 'Continue in ImportMedic'}</h2>
          <div className="seo-related-links">
            <a href={homeHref}>
              <strong>{arabic ? 'مصلّح CSV الرئيسي' : 'Core CSV Repair Workbench'}</strong>
              <span>{arabic ? 'إصلاح ملفات شوبيفاي وكويك بوكس وسترايب محليًا' : 'Repair Shopify, QuickBooks, Stripe & Xero CSVs locally'}</span>
            </a>
            <a href={studioHref}>
              <strong>{arabic ? 'استوديو تحديث الأسعار الآمن' : 'Price Update & Salla/Zid Studio'}</strong>
              <span>{arabic ? 'مقارنة أسعار الموردين وفحص سلة وزد مع ملف تراجع' : 'Compare supplier prices, check Salla/Zid & build rollback CSVs'}</span>
            </a>
            <a href={peerHref}>
              <strong>{peerLabel}</strong>
              <span>{arabic ? 'انتقل إلى دليل الفحص للمنصات الأخرى' : 'View the companion store import pre-flight guide'}</span>
            </a>
          </div>
        </section>
      </main>

      <footer className="site-footer seo-footer">
        <span>
          <bdi dir="ltr">ImportMedic</bdi> · {arabic ? 'إصلاح وفحص CSV محليًا في متصفحك' : 'Local browser CSV repair & pre-flight'}
        </span>
        <div className="seo-footer-links">
          <a href={homeHref}>{arabic ? 'الصفحة الرئيسية' : 'Home workbench'}</a>
          <a href={studioHref}>{arabic ? 'تحديث الأسعار' : 'Price Studio'}</a>
        </div>
      </footer>
    </>
  );
}
