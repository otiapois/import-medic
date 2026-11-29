import type { Faq } from './catalog';
import { CSV_VIEWER_PATH, SUPPLIER_MAPPER_LANDING_PATH } from './navigation';

type Locale = 'en' | 'ar';
type Alternates = Readonly<Record<Locale | 'x-default', string>>;

interface LandingCopy {
  heading: string;
  description: string;
  actionLabel: string;
  faq: readonly Faq[];
}

type StaticLanding = LandingCopy & {
  kind: 'static';
  path: string;
  title: string;
};

export type CsvViewerPage = StaticLanding & {
  tool: 'viewer';
  locale: 'en';
  direction: 'ltr';
  alternates?: undefined;
};

export type SupplierMapperLandingPage = StaticLanding & {
  tool: 'supplier-mapper';
  alternates: Alternates;
} & ({ locale: 'en'; direction: 'ltr' } | { locale: 'ar'; direction: 'rtl' });

export type StaticLandingPage = CsvViewerPage | SupplierMapperLandingPage;

const viewerCopy: LandingCopy = {
  heading: 'CSV viewer and validator',
  description: 'View CSV data locally and check it against your import format. Try a sample with a leading-zero SKU and Windows-1252 text.',
  actionLabel: 'Check the leading-zero and encoding sample',
  faq: [
    {
      question: 'How can I check leading zeros in an Excel-exported CSV?',
      answer: 'Open the CSV in ImportMedic and check the SKU as text. The sample shows 00123 in the preview and download. If Excel already removed the zeros, compare with the original source before editing the SKU.',
    },
    {
      question: 'What does the encoding sample show?',
      answer: 'The local Shopify repair workbench detects Windows-1252 in this sample, displays Café Tray, and exports UTF-8. Use the preview to check that the text and identifier survive the conversion.',
    },
    {
      question: 'Can I check my own CSV?',
      answer: 'Open the CSV Repair workbench, choose a supported import format, and add your CSV. Review the preview and flagged rows before downloading.',
    },
  ],
};

const supplierCopy: Record<Locale, LandingCopy> = {
  en: {
    heading: 'Map supplier CSVs for Salla, Zid and Shopify',
    description: 'Map a 1688, factory or distributor CSV or Excel sheet to a Salla, Zid or Shopify product CSV. Review column matches and calculate retail prices with the FX rate you enter.',
    actionLabel: 'Open the supplier mapper',
    faq: [
      {
        question: 'Which supplier columns can I map?',
        answer: 'The mapper recognizes Chinese, English and Arabic headers such as 货号, Item Code and رمز المنتج. Review the proposed SKU, title, cost, quantity and image columns for your chosen target. Confirm a mapping or exclusion when a column is unresolved.',
      },
      {
        question: 'How do I convert supplier costs to retail prices?',
        answer: 'Enter your exchange rate from CNY, USD or EUR to SAR, AED or USD. Choose a price multiplier or a target margin and set an optional price ending. The mapper uses the rate you enter to calculate retail prices locally.',
      },
      {
        question: 'Can I try it with a sample first?',
        answer: 'Open the English supplier mapper and run the 10-row synthetic 1688-to-Salla demo. Check the mapped columns, then open the downloaded CSV to see the leading-zero SKU 00881 and the Arabic product text.',
      },
    ],
  },
  ar: {
    heading: 'مطابقة أعمدة ملفات الموردين لسلة وزد وشوبيفاي',
    description: 'حوّل ملفات CSV أو Excel من 1688 أو من مصنع أو موزّع إلى ملف منتجات لسلة أو زد أو شوبيفاي. راجع مطابقة الأعمدة واحسب سعر البيع بسعر الصرف الذي تدخله.',
    actionLabel: 'افتح أداة مطابقة أعمدة المورد',
    faq: [
      {
        question: 'ما أعمدة المورد التي يمكن مطابقتها؟',
        answer: 'تتعرف الأداة على عناوين الأعمدة بالعربية والصينية والإنجليزية مثل رمز المنتج و货号 وItem Code. راجع الأعمدة المقترحة للرمز والاسم والتكلفة والكمية والصورة حسب المنصة، وحدّد وجهة الأعمدة الملتبسة أو استبعدها صراحةً.',
      },
      {
        question: 'كيف أحسب سعر البيع من تكلفة المورد؟',
        answer: 'أدخل سعر الصرف من اليوان الصيني أو الدولار الأمريكي أو اليورو إلى الريال السعودي أو الدرهم الإماراتي أو الدولار الأمريكي. اختر معامل السعر أو هامش الربح المستهدف، ويمكنك ضبط التقريب. تُحسب الأسعار محليًا بالسعر الذي تدخله.',
      },
      {
        question: 'هل يمكنني تجربة الأداة بملف عيّنة؟',
        answer: 'افتح الأداة باللغة الإنجليزية وشغّل عيّنة تحويل 1688 إلى سلة المكوّنة من 10 صفوف. راجع مطابقة الأعمدة، ثم افتح الملف الذي نزّلته للتحقق من رمز المنتج 00881 ونص المنتج بالعربية.',
      },
    ],
  },
};

const alternates = {
  en: SUPPLIER_MAPPER_LANDING_PATH,
  ar: `/ar${SUPPLIER_MAPPER_LANDING_PATH}`,
  'x-default': SUPPLIER_MAPPER_LANDING_PATH,
};

export const staticLandingPages: readonly StaticLandingPage[] = [
  {
    ...viewerCopy, kind: 'static', tool: 'viewer', path: CSV_VIEWER_PATH,
    title: `${viewerCopy.heading} | ImportMedic`, locale: 'en', direction: 'ltr',
  },
  {
    ...supplierCopy.en, kind: 'static', tool: 'supplier-mapper', path: alternates.en, alternates,
    title: `${supplierCopy.en.heading} | ImportMedic`, locale: 'en', direction: 'ltr',
  },
  {
    ...supplierCopy.ar, kind: 'static', tool: 'supplier-mapper', path: alternates.ar, alternates,
    title: `${supplierCopy.ar.heading} | ImportMedic`, locale: 'ar', direction: 'rtl',
  },
];
