import type { Faq } from './catalog';
import { ALT_TEXT_LANDING_PATH, CSV_VIEWER_PATH, MERGE_LANDING_PATH, QBO_LANDING_PATH, SHEET_DIFF_LANDING_PATH, SUPPLIER_MAPPER_LANDING_PATH, TEMPLATES_LANDING_PATH, UTF8_LANDING_PATH } from './navigation';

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

type A8LandingTool = 'merge-files' | 'qbo-preflight';
type A10LandingTool = 'sheet-diff' | 'alt-text-audit';
type WorkflowTool = A8LandingTool | A10LandingTool | 'encoding-inspector' | 'starter-templates';
export type WorkflowLandingPage<Tool extends WorkflowTool = A8LandingTool> = StaticLanding & {
  tool: Tool;
  locale: 'en';
  direction: 'ltr';
  alternates?: undefined;
};

export type StaticLandingPage = CsvViewerPage | SupplierMapperLandingPage | {
  [Tool in WorkflowTool]: WorkflowLandingPage<Tool>;
}[WorkflowTool];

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

const mergeCopy: LandingCopy = {
  heading: 'Merge Excel and CSV files',
  description: 'Combine two to ten CSV or Excel sheets in your browser. Align columns, preserve text SKUs such as 00123, and review duplicates before exporting a merged CSV.',
  actionLabel: 'Try the multi-file merger with sample files',
  faq: [
    {
      question: 'How do I combine multiple Excel or CSV files?',
      answer: 'Add two to ten CSV and XLSX files. Choose a visible worksheet for each workbook. Use Union to keep all columns or Intersection to keep only shared columns.',
    },
    {
      question: 'How does the merger handle duplicate SKUs?',
      answer: 'The default policy holds conflicting rows for the same SKU and collapses identical aligned rows. Choose Keep first or Keep last to resolve duplicates in file order.',
    },
    {
      question: 'Will the merged CSV keep leading zeros?',
      answer: 'Text SKUs such as 00123 stay distinct from 123. If Excel already removed a zero from the underlying identifier, check the original source before merging.',
    },
  ],
};

const qboCopy: LandingCopy = {
  heading: 'Prepare a CSV for QuickBooks Online bank upload',
  description: 'Check dates, signed amounts, and duplicate transactions locally. Download a three- or four-column bank CSV for QuickBooks Online.',
  actionLabel: 'Try QuickBooks bank preflight with a sample',
  faq: [
    {
      question: 'Which CSV layouts can I download for a QuickBooks bank upload?',
      answer: 'Choose Date, Description, and Amount or Date, Description, Credit, and Debit. The four-column CSV separates money spent and received.',
    },
    {
      question: 'How do I prevent a date such as 03/04/2026 from flipping?',
      answer: 'Choose the source date order yourself when it is ambiguous. Check duplicate or invalid rows flagged in the review and correct them in the source before exporting.',
    },
    {
      question: 'Does this tool handle journal-entry CSV or .qbo files?',
      answer: 'This workflow prepares bank-upload CSVs. Journal-entry imports require a different schema with accounts and balanced lines. The download is CSV.',
    },
  ],
};

const diffCopy: LandingCopy = {
  heading: 'Compare Two Excel or CSV Files for Differences',
  description: 'Match two local spreadsheets by SKU, handle, or a chosen key. Review added and removed rows, cell differences, and exact cent deltas before you import.',
  actionLabel: 'Compare two sample spreadsheets',
  faq: [
    {
      question: 'How do I compare two Excel files by SKU?',
      answer: 'Choose a baseline and an updated CSV or XLSX file. Select a visible worksheet for each workbook when prompted, then compare using the SKU column or another shared identifier.',
    },
    {
      question: 'Will the comparison preserve leading zeros?',
      answer: 'Text keys are matched exactly, so 00123 and 123 are separate rows. Keep leading zeros in the original file by storing the identifier as text.',
    },
    {
      question: 'What happens when my sheet contains a duplicate key?',
      answer: 'The comparison holds its report files and identifies the repeated key and source lines so you can correct the sheet or choose another key.',
    },
  ],
};

const altTextCopy: LandingCopy = {
  heading: 'Fix Missing Shopify Image Alt Text in Bulk from a CSV',
  description: 'Check a Shopify product CSV for missing image alt text, invalid image URLs, and long SEO descriptions. Review English and Arabic proposals before downloading an update and rollback.',
  actionLabel: 'Review alt text in a sample catalog',
  faq: [
    {
      question: 'Can I bulk update Shopify image alt text from a CSV?',
      answer: 'Export the product catalog, audit it locally, and review the proposed text for each flagged image. When the audit is ready, download the update and matching rollback CSVs.',
    },
    {
      question: 'How are the alt text proposals made?',
      answer: 'The auditor builds deterministic English and Arabic phrases from the product title, variant, and vendor when those fields are present. Check each proposal against its image before importing.',
    },
    {
      question: 'What else does the product SEO audit check?',
      answer: 'The audit flags duplicate product handles, image URLs with whitespace or without HTTPS, alt text longer than 125 characters, and SEO descriptions longer than 160 characters.',
    },
  ],
};

const utf8Copy: LandingCopy = {
  heading: 'CSV vs CSV UTF-8: Convert to UTF-8 BOM',
  description: 'Check what encoding a CSV uses, review garbled Arabic or European text, and download a UTF-8 BOM CSV with its original cell values and leading zeros.',
  actionLabel: 'Try the encoding inspector with a sample',
  faq: [
    {
      question: 'What is the difference between CSV and CSV UTF-8?',
      answer: 'CSV describes how fields and records are separated. UTF-8 describes how the characters are stored as bytes. A CSV can use UTF-8, Windows-1256 or another encoding.',
    },
    {
      question: 'How do I check Arabic text from a Windows-1256 CSV?',
      answer: 'Add the original CSV and review the detected encoding. If the byte evidence is ambiguous, select Windows-1256 only if you know the source used it. Compare the preview before saving.',
    },
    {
      question: 'Does UTF-8 BOM fix text already corrupted by another app?',
      answer: 'A BOM helps apps such as Excel recognize UTF-8 on open. The inspector shows suggested readings for suspected mojibake. The converted file keeps the original decoded cell values so you can review text corrections separately.',
    },
  ],
};

const templatesCopy: LandingCopy = {
  heading: 'Shopify, Salla, Zid & WooCommerce CSV Templates',
  description: 'Download a store-specific UTF-8 BOM product CSV with English and Arabic sample data and text SKUs such as 00123. Check the required columns for your target store.',
  actionLabel: 'Open the starter template demo',
  faq: [
    {
      question: 'Which store templates can I download?',
      answer: 'Choose Shopify Products, Salla v1, Zid v1 or WooCommerce Products. Each template uses the column names expected by its matching local validator.',
    },
    {
      question: 'How can I keep leading zeros in a SKU?',
      answer: 'Identifiers such as 00123 are stored as text in the CSV. If you edit it in a spreadsheet, import the SKU column as text before replacing the sample rows.',
    },
    {
      question: 'Can I upload the sample data directly to a live store?',
      answer: 'The rows are synthetic examples. Replace them with your product data and run the checks again before uploading to your store.',
    },
  ],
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
  {
    ...mergeCopy, kind: 'static', tool: 'merge-files', path: MERGE_LANDING_PATH,
    title: `${mergeCopy.heading} | ImportMedic`, locale: 'en', direction: 'ltr',
  },
  {
    ...qboCopy, kind: 'static', tool: 'qbo-preflight', path: QBO_LANDING_PATH,
    title: `${qboCopy.heading} | ImportMedic`, locale: 'en', direction: 'ltr',
  },
  {
    ...diffCopy, kind: 'static', tool: 'sheet-diff', path: SHEET_DIFF_LANDING_PATH,
    title: `${diffCopy.heading} | ImportMedic`, locale: 'en', direction: 'ltr',
  },
  {
    ...altTextCopy, kind: 'static', tool: 'alt-text-audit', path: ALT_TEXT_LANDING_PATH,
    title: `${altTextCopy.heading} | ImportMedic`, locale: 'en', direction: 'ltr',
  },
  {
    ...utf8Copy, kind: 'static', tool: 'encoding-inspector', path: UTF8_LANDING_PATH,
    title: 'CSV vs CSV UTF-8 BOM Converter | ImportMedic', locale: 'en', direction: 'ltr',
  },
  {
    ...templatesCopy, kind: 'static', tool: 'starter-templates', path: TEMPLATES_LANDING_PATH,
    title: 'Shopify, Salla, Zid & WooCommerce CSV Templates | ImportMedic', locale: 'en', direction: 'ltr',
  },
];
