import type { Faq } from './catalog';
import type { GuidedDemoTaskId } from './demo-intent';
import { landingNavLinks } from './navigation';

type LandingLocale = 'en' | 'ar';

interface LandingCopy {
  heading: string;
  description: string;
  actionLabel: string;
  faq: readonly Faq[];
}

export interface SeoLandingPage extends LandingCopy {
  path: string;
  title: string;
  locale: LandingLocale;
  direction: 'ltr' | 'rtl';
  action: GuidedDemoTaskId;
  alternates: Readonly<Record<LandingLocale | 'x-default', string>>;
}

const pairs = [
  {
    path: landingNavLinks.sallaZid.path,
    action: 'salla-zid',
    en: {
      heading: landingNavLinks.sallaZid.label,
      description: 'Check a Salla or Zid product CSV for duplicate SKUs, invalid prices, and missing fields before importing. Review the issues locally in your browser.',
      actionLabel: 'Check the 10-row Salla sample',
      faq: [
        {
          question: 'What does the sample show?',
          answer: 'The sample opens the English workbench and checks a synthetic Salla catalog with 10 rows. You can review the flagged rows and compare prices with the previous catalog.',
        },
        {
          question: 'Can I check a Zid CSV or use my own file?',
          answer: 'Yes. Choose Salla or Zid in the workbench and add your product CSV. A previous catalog is optional for comparing prices. The check is free and runs on your device.',
        },
      ],
    },
    ar: {
      heading: 'إصلاح ملفات CSV للاستيراد إلى سلة وزد',
      description: 'افحص ملف منتجات سلة أو زد قبل الاستيراد لاكتشاف رموز المنتجات المكررة والأسعار غير الصالحة والحقول الناقصة. راجع المشكلات محليًا في متصفحك.',
      actionLabel: 'افحص ملف سلة التجريبي المكوّن من ١٠ صفوف',
      faq: [
        {
          question: 'ماذا يعرض الملف التجريبي؟',
          answer: 'يفتح المثال أداة الفحص باللغة الإنجليزية ويفحص كتالوج سلة تجريبيًا من ١٠ صفوف. يمكنك مراجعة الصفوف التي رصدت فيها الأداة مشكلات ومقارنة الأسعار بالكتالوج السابق.',
        },
        {
          question: 'هل يمكنني فحص ملف زد أو استخدام ملفي الخاص؟',
          answer: 'نعم. اختر سلة أو زد في أداة الفحص وأضف ملف المنتجات بصيغة CSV. يمكنك إضافة كتالوج سابق إذا أردت مقارنة الأسعار. الفحص مجاني ويجري على جهازك.',
        },
      ],
    },
  },
  {
    path: landingNavLinks.shopifyWooCommerce.path,
    action: 'repair',
    en: {
      heading: landingNavLinks.shopifyWooCommerce.label,
      description: 'Fix formatting errors in Shopify product CSVs and review WooCommerce price updates before import. Your files stay in your browser.',
      actionLabel: 'Repair a sample Shopify CSV',
      faq: [
        {
          question: 'What can I check in the Shopify sample?',
          answer: 'The sample opens the English repair workbench and runs a synthetic Shopify product CSV through the same checks as your own file. You can review the changes before downloading.',
        },
        {
          question: 'How do I check a WooCommerce price update?',
          answer: 'Choose WooCommerce in the Price Update Studio. Compare a WooCommerce export against a supplier sheet to review price changes for existing products and variations before importing an update.',
        },
        {
          question: 'Does the sample cost anything or upload data?',
          answer: 'The sample and current CSV tools are free. Files are processed on your device, and you decide whether to import a downloaded file into your store.',
        },
      ],
    },
    ar: {
      heading: 'إصلاح ملفات CSV لشوبيفاي وووكومرس',
      description: 'أصلح أخطاء التنسيق في ملفات منتجات شوبيفاي وراجع تحديثات أسعار ووكومرس قبل الاستيراد. تبقى ملفاتك في متصفحك.',
      actionLabel: 'أصلح ملف شوبيفاي التجريبي',
      faq: [
        {
          question: 'ما الذي يمكنني مراجعته في مثال شوبيفاي؟',
          answer: 'يفتح المثال أداة الإصلاح باللغة الإنجليزية ويفحص ملف منتجات شوبيفاي تجريبيًا بالطريقة نفسها التي يفحص بها ملفك. يمكنك مراجعة التعديلات قبل التنزيل.',
        },
        {
          question: 'كيف أراجع تحديث أسعار ووكومرس؟',
          answer: 'اختر ووكومرس في أداة تحديث الأسعار. قارن ملفًا مصدّرًا من ووكومرس بملف المورد لتراجع تغييرات أسعار المنتجات الحالية وخياراتها قبل استيراد التحديث.',
        },
        {
          question: 'هل المثال مدفوع أو يتطلب رفع البيانات؟',
          answer: 'المثال وأدوات CSV الحالية مجانية. تُعالَج الملفات على جهازك وأنت من يقرر إن كنت ستستورد الملف الذي نزّلته إلى متجرك.',
        },
      ],
    },
  },
] as const satisfies readonly { path: string; action: GuidedDemoTaskId; en: LandingCopy; ar: LandingCopy }[];

export const seoLandingPages: readonly SeoLandingPage[] = pairs.flatMap(({ path, action, en, ar }) => {
  const alternates = { en: path, ar: `/ar${path}`, 'x-default': path };
  return [
    { ...en, path, title: `${en.heading} | ImportMedic`, locale: 'en', direction: 'ltr', action, alternates },
    { ...ar, path: alternates.ar, title: `${ar.heading} | ImportMedic`, locale: 'ar', direction: 'rtl', action, alternates },
  ];
});
