import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import type { UiMessage } from '../i18n/en';
import { UI_LOCALES, type UiLocale } from '../i18n/ui-locale';
import { useUiLocale } from '../i18n/useUiLocale';
import { mountSitePath } from '../seo/base-path.mjs';
import type { Faq } from '../seo/catalog';
import type { WorkbenchClientPage } from '../seo/routes';
import type { CatalogSessionClient, SimpleHomeDownload, SimpleHomeSource, SimpleHomeSummary } from '../workers/catalogProtocol';
import { downloadFile } from './downloadFile';
import { copyPlainTextChecklist } from './fixChecklist';
import type {
  SimpleBlockingItem,
  SimpleAnalyzeOptions,
  SimpleFixedGroup,
  SimpleInlineEdit,
  SimpleLocale,
  SimplePlatformKind,
} from './simpleHomeEngine';

const ShortcutsDialog = lazy(() => import('../ShortcutsDialog'));

const ACCEPT_EXTENSIONS =
  '.xlsx,.xls,.csv,.tsv,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel';

const LOCALE_ORDER: readonly UiLocale[] = ['ar', 'en', 'zh-CN'];

const PLATFORM_LABELS: Record<SimplePlatformKind, UiMessage> = {
  'shopify-products': 'Shopify Products',
  'salla-v1': 'Salla v1',
  'zid-v1': 'Zid v1',
  'quickbooks-bank': 'QuickBooks Bank',
  'stripe-paypal': 'Stripe / PayPal',
  'generic-csv': 'Generic CSV',
};

const PLATFORM_ORDER_BY_LOCALE: Record<UiLocale, readonly SimplePlatformKind[]> = {
  en: ['shopify-products', 'quickbooks-bank', 'stripe-paypal', 'salla-v1', 'zid-v1', 'generic-csv'],
  ar: ['salla-v1', 'zid-v1', 'shopify-products', 'quickbooks-bank', 'stripe-paypal', 'generic-csv'],
  'zh-CN': ['shopify-products', 'salla-v1', 'zid-v1', 'quickbooks-bank', 'stripe-paypal', 'generic-csv'],
};

const WORKS_WITH_BY_LOCALE: Record<UiLocale, string> = {
  en: 'Shopify · WooCommerce · QuickBooks · Salla · Zid',
  ar: 'Salla · Zid · Shopify · WooCommerce · QuickBooks',
  'zh-CN': '通用商品表 · Shopify · Salla · Zid · WooCommerce',
};

const FIX_LABELS: Record<SimpleFixedGroup['labelKey'], UiMessage> = {
  'price-normalized': 'Price currency symbols & separators normalized',
  'sku-leading-zero': 'Leading zeros in SKUs kept as text',
  'handle-normalized': 'Product handles formatted for store import',
  'published-normalized': 'Published flags normalized',
  'whitespace-trimmed': 'Extra whitespace trimmed',
  'encoding-utf8-bom': 'Encoding & line breaks cleaned for Excel',
  'image-separator': 'Image URL separators cleaned',
  'header-normalized': 'Store column headers matched',
  'date-amount-normalized': 'Dates & amounts standardized',
  'inline-edited': 'Inline edits applied locally',
  'leading-banner-rows': 'Skipped {count} leading banner rows',
  'arabic-indic-digits': 'Arabic-Indic digits converted to 0–9',
  'image-url-whitespace': 'Whitespace trimmed from image URLs',
  'barcode-separators': 'Spaces and dashes removed from valid barcodes',
  'weight-unit-suffix': 'Matching shipping weight units removed',
  'listing-hidden-characters': 'Invisible formatting marks removed',
  'listing-whitespace': 'Extra spacing removed from titles and tags',
  'currency-amount-normalized': 'Accounting amount formatting cleaned',
  'tax-rate-normalized': 'Tax percentages kept as displayed',
  'generic-fix': 'Automatic formatting cleanup',
};

const BLOCKER_TITLES: Record<SimpleBlockingItem['titleKey'], UiMessage> = {
  'price-invalid': 'Price is missing or invalid',
  'title-garbled': 'Garbled or unreadable text',
  'duplicate-sku': 'Duplicate SKU in file',
  'sku-scientific': 'SKU damaged by spreadsheet formatting',
  'date-ambiguous': 'Date order is ambiguous',
  'formula-cell': 'Formula cell cannot be guessed',
  'missing-required': 'Required store column or value missing',
  'invalid-file': 'File could not be read locally',
  'invalid-xlsx': 'Excel workbook is damaged or unsupported',
  'encrypted-workbook': 'Excel workbook is password-protected',
  'unavailable-worksheet': 'No visible worksheet selected',
  'empty-worksheet': 'This worksheet has no data rows',
  'worksheet-too-large': 'This worksheet is too large to check here',
  'legacy-xls': 'Legacy .xls binary format detected',
  'variant-duplicate-options': 'Duplicate variant options',
  'variant-missing-option': 'Variant option is missing',
  'variant-missing-parent-title': 'Parent product title is missing',
  'inverted-compare-at-price': 'Compare-at price is below the selling price',
  'invalid-sale-price': 'Sale price must be below the regular price',
  'below-cost-price': 'Selling price is below cost',
  'active-zero-price': 'Active product has a zero price',
  'extreme-discount': 'Compare-at price is at least five times the selling price',
  'invalid-image-path': 'Image path needs a web URL',
  'invalid-stock-quantity': 'Stock quantity needs a whole number of zero or more',
  'scientific-barcode': 'Barcode damaged by spreadsheet formatting',
  'invalid-gtin-check-digit': 'Barcode check digit is invalid',
  'invalid-gtin-format': 'Barcode format needs a check',
  'duplicate-barcode': 'Barcode is shared by different products',
  'invalid-shipping-weight': 'Shipping weight needs a number of zero or more',
  'shipping-unit-mismatch': 'Shipping weight unit does not match the column',
  'duplicate-standalone-handle': 'Standalone products share a handle',
  'invalid-accounting-amount': 'Accounting amount is missing or invalid',
  'invalid-tax-rate': 'Tax rate is unreadable',
  'tax-rate-out-of-range': 'Tax rate is outside 0–30%',
  'tax-total-mismatch': 'Subtotal plus tax does not match total',
  'invalid-accounting-currency': 'Currency code needs a check',
  'accounting-currency-conflict': 'Currency markings disagree or are incomplete',
  'ambiguous-tax-columns': 'More than one column could contain a tax total',
  'unsafe-description-markup': 'Product description contains unsafe markup',
  'invalid-listing-slug': 'Product link contains an invalid character',
  'seo-title-too-long': 'Search title is too long',
  'seo-description-too-long': 'Search description is too long',
  'listing-reference-conflict': 'Removing hidden marks would change a product link',
  'invalid-csv': 'CSV quoting is malformed',
  'ambiguous-encoding': 'File encoding needs confirmation',
  'ambiguous-delimiter': 'Column separator needs confirmation',
  'ambiguous-platform': 'Import format needs confirmation',
  'formula-risk': 'Text may be read as a spreadsheet formula',
  'xlsx-identifier-number-format': 'Excel identifier format needs a check',
  'invalid-regular-price': 'Regular price is invalid',
  'invalid-sale-price-value': 'Sale price is invalid',
  'generic-blocker': 'Row needs manual check in source',
};

const PROCESS_STEPS: readonly UiMessage[] = [
  'Read file',
  'Detect encoding & garbled text',
  'Match store platform columns',
  'Triage: fixable vs. check in source',
];

type HistoryEntry =
  | { kind: 'edit'; edit: SimpleInlineEdit }
  | { kind: 'skip'; row: number };

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileBadge(filename: string): string {
  if (/\.xlsx$/i.test(filename)) return 'XLSX';
  if (/\.xls$/i.test(filename)) return 'XLS';
  if (/\.tsv$/i.test(filename)) return 'TSV';
  return 'CSV';
}

export function SimpleHomeShell({
  page,
  faqItems,
  faqHtml,
  onOpenAdvanced,
}: {
  page: WorkbenchClientPage;
  faqItems?: readonly Faq[];
  faqHtml?: string;
  onOpenAdvanced?: (target: string) => void;
}) {
  const { locale, selected, t, copy, select } = useUiLocale();
  const base = import.meta.env.BASE_URL;

  const [phase, setPhase] = useState<'idle' | 'processing' | 'result'>('idle');
  const [isChecking, setIsChecking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<UiMessage | ''>('');
  const [pendingFile, setPendingFile] = useState<SimpleHomeSource | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [sampleMode, setSampleMode] = useState<'block' | 'pass' | null>(null);
  const [result, setResult] = useState<SimpleHomeSummary | null>(null);
  const [overridePlatform, setOverridePlatform] = useState<SimplePlatformKind | undefined>(undefined);
  const [worksheet, setWorksheet] = useState<string | undefined>(undefined);
  const [edits, setEdits] = useState<SimpleInlineEdit[]>([]);
  const [skippedRows, setSkippedRows] = useState<number[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [inlineErrors, setInlineErrors] = useState<Record<string, UiMessage>>({});
  const [copiedChecklist, setCopiedChecklist] = useState(false);
  const [advOpen, setAdvOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [shortcutOrigin, setShortcutOrigin] = useState<HTMLElement>();
  const [characterKeys, setCharacterKeys] = useState(true);

  const runToken = useRef(0);
  const resultToken = useRef(0);
  const activeAnalysis = useRef<{ controller: AbortController; client?: CatalogSessionClient }>(undefined);
  const toastTimer = useRef<number | undefined>(undefined);
  const menuRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);
  const shortcutsButton = useRef<HTMLButtonElement>(null);
  const changingWorksheet = worksheet !== undefined && worksheet !== result?.activeWorksheet;
  const resultActionsDisabled = isChecking || changingWorksheet;
  const activeSheet = result?.worksheetMetadata?.find(({ name }) => name === result.activeWorksheet);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2800);
  }, []);

  const invalidateAnalysis = useCallback(() => {
    const token = ++runToken.current;
    activeAnalysis.current?.controller.abort();
    activeAnalysis.current = undefined;
    return token;
  }, []);

  useEffect(() => () => {
    invalidateAnalysis();
    if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current);
  }, [invalidateAnalysis]);

  // Global '?' shortcut to keep existing keyboard-shortcut contract green
  useEffect(() => {
    if (!characterKeys || shortcutOrigin) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setLangOpen(false);
        return;
      }
      if (
        event.key !== '?' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        document.designMode === 'on' ||
        document.querySelector('dialog[open]')
      ) {
        return;
      }
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, select, textarea, [role="textbox"], [role="combobox"]'))) {
        return;
      }
      const focused = document.activeElement;
      const origin = focused instanceof HTMLElement && focused !== document.body ? focused : shortcutsButton.current;
      if (!origin) return;
      event.preventDefault();
      setShortcutOrigin(origin);
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [characterKeys, shortcutOrigin]);

  // Close menus on outside click
  useEffect(() => {
    if (!menuOpen && !langOpen) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuOpen && menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false);
      if (langOpen && langRef.current && !langRef.current.contains(target)) setLangOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [langOpen, menuOpen]);

  const executeAnalysis = useCallback(async (
    fileData: SimpleHomeSource,
    { animate, ...options }: SimpleAnalyzeOptions & { animate?: boolean },
  ) => {
    const token = invalidateAnalysis();
    const analysis: NonNullable<typeof activeAnalysis.current> = { controller: new AbortController() };
    activeAnalysis.current = analysis;
    const { signal } = analysis.controller;
    setIsChecking(true);
    setCopiedChecklist(false);
    setFileError('');
    setInlineErrors({});

    if (animate !== false) {
      setPendingFile(fileData);
      setStepIndex(0);
      setPhase('processing');
    }

    try {
      const { openCatalogSession } = await import('../workers/useCatalogWorker');
      if (runToken.current !== token) return;

      const waitTick = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));
      const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const stepDelay = animate === false || reducedMotion ? 0 : 95;

      if (stepDelay > 0) {
        setStepIndex(1);
        await waitTick(stepDelay);
        if (runToken.current !== token) return;
        setStepIndex(2);
        await waitTick(stepDelay);
        if (runToken.current !== token) return;
      }

      const { client } = await openCatalogSession(token, signal);
      if (runToken.current !== token) return;
      analysis.client = client;
      const nextResult = await client.request({ type: 'simple-check', source: fileData, options });
      if (runToken.current !== token) return;

      if (stepDelay > 0) {
        setStepIndex(4);
        await waitTick(stepDelay);
        if (runToken.current !== token) return;
      }

      resultToken.current = token;
      setResult(nextResult);
      const nextDrafts: Record<string, string> = {};
      for (const item of nextResult.blockingItems) {
        if (item.suggestedFix) nextDrafts[item.id] = item.suggestedFix;
      }
      setDraftValues(nextDrafts);
      setIsChecking(false);
      setPhase('result');
    } catch {
      if (runToken.current === token) {
        invalidateAnalysis();
        setIsChecking(false);
        setPhase('idle');
        setFileError('File could not be read locally');
      }
    }
  }, [invalidateAnalysis]);

  const handleUserFiles = useCallback(async (files: FileList | readonly File[]) => {
    const file = files[0];
    if (!file) return;
    if (!/\.(xlsx|xls|csv|tsv)$/i.test(file.name)) {
      setFileError('Choose an Excel (.xlsx/.xls), CSV, or TSV file.');
      return;
    }
    const token = invalidateAnalysis();
    setSampleMode(null);
    setOverridePlatform(undefined);
    setWorksheet(undefined);
    setEdits([]);
    setSkippedRows([]);
    setHistory([]);
    setAdvOpen(false);
    // Transition to processing UI immediately (<100ms feedback!) before reading large files.
    setPendingFile({ filename: file.name, bytes: new Uint8Array(0) });
    setStepIndex(0);
    setPhase('processing');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (runToken.current !== token) return;
      const fileData = { filename: file.name, bytes, mimeType: file.type };
      setPendingFile(fileData);
      await executeAnalysis(fileData, { animate: true });
    } catch {
      if (runToken.current !== token) return;
      setPhase('idle');
      setFileError('File could not be read locally');
    }
  }, [executeAnalysis, invalidateAnalysis]);

  const runSample = useCallback(async (mode: 'block' | 'pass', animate = true, targetLocale: SimpleLocale = selected) => {
    const token = invalidateAnalysis();
    setIsChecking(true);
    setSampleMode(mode);
    setOverridePlatform(undefined);
    setWorksheet(undefined);
    setEdits([]);
    setSkippedRows([]);
    setHistory([]);
    setAdvOpen(false);
    if (animate) {
      const placeholderName =
        targetLocale === 'ar'
          ? mode === 'block' ? 'salla-zid-sample.csv' : 'salla-zid-clean.csv'
          : targetLocale === 'zh-CN'
            ? mode === 'block' ? 'products-zh-sample.csv' : 'products-zh-clean.csv'
            : mode === 'block' ? 'shopify-products-sample.csv' : 'shopify-products-clean.csv';
      setPendingFile({ filename: placeholderName, bytes: new Uint8Array(0) });
      setStepIndex(0);
      setPhase('processing');
    }
    try {
      const engine = await import('./simpleHomeEngine');
      if (runToken.current !== token) return;
      const sample = mode === 'block' ? engine.buildSimpleBlockedSample(targetLocale) : engine.buildSimplePassSample(targetLocale);
      setPendingFile(sample);
      await executeAnalysis(sample, { animate });
    } catch {
      if (runToken.current !== token) return;
      setIsChecking(false);
      setPhase('idle');
      setFileError('File could not be read locally');
    }
  }, [executeAnalysis, invalidateAnalysis, selected]);

  const chooseLocale = useCallback((next: UiLocale) => {
    setLangOpen(false);
    try {
      window.localStorage.setItem('importmedic.locale', next);
      window.localStorage.setItem('smart-tools-language', next === 'zh-CN' ? 'zh' : next);
      const url = new URL(window.location.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.set('lang', next === 'zh-CN' ? 'zh' : next);
        window.history.replaceState(null, '', url.toString());
      }
    } catch {
      // Ignore storage or history restriction
    }
    select(next);
    if (sampleMode !== null) {
      void runSample(sampleMode, false, next);
    }
  }, [runSample, sampleMode, select]);

  const handleDrop = useCallback((event: DragEvent<HTMLLabelElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setDragging(false);
    void handleUserFiles(event.dataTransfer.files);
  }, [handleUserFiles]);

  const applyInlineEdit = useCallback((item: SimpleBlockingItem) => {
    if (!pendingFile || resultToken.current !== runToken.current) return;
    const raw = (draftValues[item.id] ?? '').trim();
    if (!raw) {
      setInlineErrors(prev => ({
        ...prev,
        [item.id]: 'Please enter a value before applying, or click Skip row.',
      }));
      document.getElementById(`p1-inline-${item.id}`)?.focus();
      return;
    }
    const guardrailPrice = item.titleKey === 'inverted-compare-at-price' || item.titleKey === 'invalid-sale-price' ||
      item.titleKey === 'below-cost-price' || item.titleKey === 'active-zero-price' || item.titleKey === 'extreme-discount';
    if (guardrailPrice && !/^(?:[0-9٠-٩۰-۹]+(?:\.[0-9٠-٩۰-۹]+)?|\.[0-9٠-٩۰-۹]+)$/u.test(raw)) {
      setInlineErrors(prev => ({ ...prev, [item.id]: 'Enter the verified amount using digits and a period for decimals.' }));
      document.getElementById(`p1-inline-${item.id}`)?.focus();
      return;
    }
    if (item.titleKey === 'price-invalid') {
      const cleaned = raw.replace(/^[$€£¥\s]+|[\s,]+$/g, '').replace(/,/g, '');
      const parsedPrice = Number(cleaned);
      if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
        setInlineErrors(prev => ({
          ...prev,
          [item.id]: 'Enter a valid price (for example 125.00), or skip this row.',
        }));
        document.getElementById(`p1-inline-${item.id}`)?.focus();
        return;
      }
    }
    setInlineErrors(prev => {
      if (!(item.id in prev)) return prev;
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    const edit: SimpleInlineEdit = { row: item.row, column: item.column, columnIndex: item.columnIndex, value: raw };
    const nextEdits = [...edits, edit];
    const nextHistory: HistoryEntry[] = [...history, { kind: 'edit', edit }];
    setEdits(nextEdits);
    setHistory(nextHistory);
    void executeAnalysis(pendingFile, {
      overridePlatform,
      worksheet,
      edits: nextEdits,
      skippedRows,
      animate: false,
    });
  }, [draftValues, edits, executeAnalysis, history, overridePlatform, pendingFile, skippedRows, worksheet]);

  const skipBlockerRow = useCallback((item: SimpleBlockingItem) => {
    if (!pendingFile || resultToken.current !== runToken.current) return;
    const nextSkipped = [...skippedRows, item.row];
    const nextHistory: HistoryEntry[] = [...history, { kind: 'skip', row: item.row }];
    setSkippedRows(nextSkipped);
    setHistory(nextHistory);
    void executeAnalysis(pendingFile, {
      overridePlatform,
      worksheet,
      edits,
      skippedRows: nextSkipped,
      animate: false,
    });
  }, [edits, executeAnalysis, history, overridePlatform, pendingFile, skippedRows, worksheet]);

  const undoLastChange = useCallback(() => {
    if (!pendingFile || resultToken.current !== runToken.current || history.length === 0) return;
    const last = history[history.length - 1];
    const nextHistory = history.slice(0, -1);
    let nextEdits = edits;
    let nextSkipped = skippedRows;
    if (last.kind === 'edit') {
      nextEdits = edits.slice(0, -1);
      setEdits(nextEdits);
    } else {
      nextSkipped = skippedRows.slice(0, -1);
      setSkippedRows(nextSkipped);
    }
    setHistory(nextHistory);
    void executeAnalysis(pendingFile, {
      overridePlatform,
      worksheet,
      edits: nextEdits,
      skippedRows: nextSkipped,
      animate: false,
    });
  }, [edits, executeAnalysis, history, overridePlatform, pendingFile, skippedRows, worksheet]);

  const changeFormat = useCallback((nextPlatform: SimplePlatformKind) => {
    if (!pendingFile || resultToken.current !== runToken.current) return;
    setOverridePlatform(nextPlatform);
    void executeAnalysis(pendingFile, {
      overridePlatform: nextPlatform,
      worksheet,
      edits,
      skippedRows,
      animate: false,
    });
  }, [edits, executeAnalysis, pendingFile, skippedRows, worksheet]);

  const changeWorksheet = useCallback((nextSheet: string) => {
    if (!pendingFile) return;
    setWorksheet(nextSheet);
    setOverridePlatform(undefined);
    setEdits([]);
    setSkippedRows([]);
    setHistory([]);
    setDraftValues({});
    setToast('');
    void executeAnalysis(pendingFile, {
      worksheet: nextSheet,
      animate: false,
    });
  }, [executeAnalysis, pendingFile]);

  const resetToIdle = useCallback(() => {
    invalidateAnalysis();
    setIsChecking(false);
    setPhase('idle');
    setResult(null);
    setPendingFile(null);
    setSampleMode(null);
    setOverridePlatform(undefined);
    setWorksheet(undefined);
    setEdits([]);
    setSkippedRows([]);
    setHistory([]);
    setCopiedChecklist(false);
    setAdvOpen(false);
    setFileError('');
  }, [invalidateAnalysis]);

  const formatBlockerDetail = useCallback((item: SimpleBlockingItem): string => {
    switch (item.titleKey) {
      case 'title-garbled':
        return item.suggestedToken
          ? t('Suggested reading: {text}', { text: item.suggestedToken })
          : t('Check this cell in your original file and enter the verified value.');
      case 'price-invalid':
        return t('Enter a valid price (for example 125.00), or skip this row.');
      case 'duplicate-sku':
        return t('Each product needs a unique SKU. Change this SKU or skip the duplicate row.');
      case 'variant-duplicate-options':
        return item.relatedRow === undefined
          ? t('Check the original file for the correct option combination.')
          : t('These options also appear on row {row}. Check the original file for the correct values.', { row: item.relatedRow });
      case 'variant-missing-option':
        return t('Enter the verified option value for this variant.');
      case 'variant-missing-parent-title':
        return t('Enter the product title on the first row for this product.');
      case 'inverted-compare-at-price':
        return t('Check both values in the source. Enter a compare-at price at least as high as the selling price.');
      case 'invalid-sale-price':
        return t('Enter a verified sale price below the regular price.');
      case 'below-cost-price':
        return t('Check the original cost and enter the verified selling price.');
      case 'active-zero-price':
        return t('Check the verified selling price for this active product.');
      case 'extreme-discount':
        return t('Check the source for a misplaced decimal and enter the verified compare-at price.');
      case 'invalid-image-path':
        return t('Enter a complete HTTP or HTTPS image address.');
      case 'invalid-stock-quantity':
        return t('Enter the verified stock quantity as a whole number of zero or more.');
      case 'scientific-barcode':
        return t('Recover the exact original barcode. The spreadsheet may have rounded its digits.');
      case 'invalid-gtin-check-digit':
        if (item.expectedCheckDigit !== undefined) {
          return t('Expected last digit: {digit}. Check the full barcode against the original before replacing it.', { digit: item.expectedCheckDigit });
        }
        return t('Use the exact original barcode with its leading zeros.');
      case 'invalid-gtin-format':
        return t('Use the exact original barcode with its leading zeros.');
      case 'duplicate-barcode':
        return item.relatedRow === undefined
          ? t('Use the exact original barcode with its leading zeros.')
          : t('Also used on row {row}. Enter the verified barcode for this product.', { row: item.relatedRow });
      case 'invalid-shipping-weight':
        return t('Check the original weight and enter a nonnegative number.');
      case 'shipping-unit-mismatch':
        return item.expectedUnit
          ? t('This column uses {unit}. Check the original weight unit before entering the verified amount.', { unit: item.expectedUnit })
          : t('Check the original weight unit before entering an amount for this column.');
      case 'duplicate-standalone-handle':
        return item.relatedRow === undefined
          ? t('Check this cell in your original file and enter the verified value.')
          : t('Also used on row {row}. Give these standalone products different store handles.', { row: item.relatedRow });
      case 'invalid-accounting-amount':
        return t('Check the original amount and enter the verified decimal value.');
      case 'invalid-tax-rate':
      case 'tax-rate-out-of-range':
        return t('Check the original tax rate and enter the verified percentage.');
      case 'tax-total-mismatch':
        return item.expectedTotal === undefined
          ? t('Check the subtotal, tax, and total against the original invoice.')
          : t('Subtotal plus tax equals {total}. Check all three amounts in the original invoice.', { total: item.expectedTotal });
      case 'invalid-accounting-currency':
      case 'accounting-currency-conflict':
        return item.relatedRow === undefined
          ? t('Verify the original currency before editing the amount or currency code.')
          : t('Compare the currency on row {row} with this amount before editing.', { row: item.relatedRow });
      case 'ambiguous-tax-columns':
        return t('Use one column for each of subtotal, tax, and total in the original file.');
      case 'unsafe-description-markup':
        return t('Check the source and enter a product description that is safe to publish.');
      case 'invalid-listing-slug':
        return t('Enter the verified product link name without spaces or URL separators.');
      case 'seo-title-too-long':
      case 'seo-description-too-long':
        return t('Check the source and shorten this text to {limit} characters or fewer.', { limit: item.limit ?? '' });
      case 'listing-reference-conflict':
        return item.relatedRow === undefined
          ? t('Verify the original product identifier before changing it.')
          : t('This identifier affects row {row}. Verify both original values before editing.', { row: item.relatedRow });
      case 'sku-scientific':
        return t('Spreadsheet rounded this SKU. Restore the original digits from your source sheet.');
      case 'date-ambiguous':
        return t('Enter the date as YYYY-MM-DD so the day and month are unambiguous.');
      case 'formula-cell':
        return t('Replace the spreadsheet formula with a plain verified value.');
      case 'legacy-xls':
        return t('Save this file as .xlsx or CSV UTF-8 in Excel, then drop it here.');
      case 'missing-required':
        return t('Fill in the missing required value, or skip this row.');
      case 'invalid-file':
        return t('File could not be read locally');
      case 'invalid-xlsx':
        return t('Save a fresh .xlsx or CSV UTF-8 copy in Excel, then try again.');
      case 'encrypted-workbook':
        return t('Open the workbook in Excel and save an unprotected copy before uploading it.');
      case 'unavailable-worksheet':
        return t('Choose a visible worksheet in the Excel workbook.');
      case 'empty-worksheet':
        return t('Choose a worksheet with at least one row below the headers.');
      case 'worksheet-too-large':
        return t('Choose a smaller worksheet or split it into smaller files.');
      case 'invalid-csv':
        return item.endRow === undefined || item.endRow === item.row
          ? t('Correct the quoting in the original file and upload it again.')
          : t('Correct the quoting from row {first} to row {last} in the original file and upload it again.', { first: item.row, last: item.endRow });
      case 'ambiguous-encoding':
        return t('Confirm the file encoding in the encoding tool, or save a verified UTF-8 copy and upload it again.');
      case 'ambiguous-delimiter':
        return t('Check the column separator in the original file and save a copy with one consistent separator.');
      case 'ambiguous-platform':
        return t('Choose the intended import format before exporting.');
      case 'formula-risk':
        return t('Replace the spreadsheet formula with a plain verified value.');
      case 'xlsx-identifier-number-format':
        return t('Enter the exact text identifier shown in the original worksheet, including its leading zeros.');
      case 'invalid-regular-price':
      case 'invalid-sale-price-value':
        return t('Check the original amount and enter the verified decimal value.');
      default:
        return t('Check this cell in your original file and enter the verified value.');
    }
  }, [t]);

  const requestSimpleArtifact = useCallback(async (request: SimpleHomeDownload) => {
    const token = runToken.current;
    const client = activeAnalysis.current?.client;
    if (!client || resultToken.current !== token) return undefined;
    try {
      const artifact = await client.request(request);
      return runToken.current === token ? artifact : undefined;
    } catch {
      if (runToken.current === token) setFileError('Could not prepare this download.');
      return undefined;
    }
  }, []);

  const handlePrimaryAction = useCallback(async () => {
    if (!result || resultToken.current !== runToken.current) return;
    const download = result.status === 'pass' && result.hasFixedCsv
      ? await requestSimpleArtifact({ type: 'simple-download', artifact: 'fixed-csv' })
      : await requestSimpleArtifact({
          type: 'simple-download',
          artifact: 'review-xlsx',
          copy: {
            sheetName: t('Review Needed'),
            rowHeader: t('Row'),
            actionHeader: t('Action Needed'),
            columnHeader: selected === 'en' ? 'Column' : t('Field column'),
            detailsHeader: t('Details'),
          },
          labels: result.blockingItems.map(item => ({
            id: item.id, title: t(BLOCKER_TITLES[item.titleKey]), detail: formatBlockerDetail(item),
          })),
        });
    if (!download) return;
    downloadFile(download.filename, download.bytes, download.mime);
    showToast(t('Downloaded {filename}.', { filename: download.filename }));
  }, [formatBlockerDetail, requestSimpleArtifact, result, selected, showToast, t]);

  const handleCopyChecklist = useCallback(async () => {
    const token = runToken.current;
    if (!result || resultToken.current !== token || result.blockingItems.length === 0) return;
    const header = t('Checklist for {filename}', { filename: result.filename });
    const lines = result.blockingItems.map(item =>
      `- ${t('Row {count}', { count: item.row })}${item.column ? ` · ${item.column}` : ''}: ${t(BLOCKER_TITLES[item.titleKey])}${item.rawToken ? ` [${item.rawToken}]` : ''} — ${formatBlockerDetail(item)}`,
    );
    const checklist = `${header}\n${lines.join('\n')}\n`;
    const ok = await copyPlainTextChecklist(checklist);
    if (runToken.current !== token) return;
    setCopiedChecklist(true);
    if (ok) {
      showToast(t('Copied {count} risky rows. Paste them anywhere.', { count: result.blockedRowCount }));
    }
  }, [formatBlockerDetail, result, showToast, t]);

  const handleDownloadFixedXlsx = useCallback(async () => {
    if (!result?.hasFixedXlsx) return;
    const download = await requestSimpleArtifact({ type: 'simple-download', artifact: 'fixed-xlsx', sheetName: t('Fixed Catalog') });
    if (!download) return;
    downloadFile(download.filename, download.bytes, download.mime);
    showToast(t('Downloaded {filename}.', { filename: download.filename }));
  }, [requestSimpleArtifact, result, showToast, t]);

  const handleDownloadRollback = useCallback(async () => {
    if (!result?.hasOriginal) return;
    const download = await requestSimpleArtifact({ type: 'simple-download', artifact: 'original' });
    if (!download) return;
    downloadFile(download.filename, download.bytes, download.mime);
    showToast(t('Downloaded {filename}.', { filename: download.filename }));
  }, [requestSimpleArtifact, result, showToast, t]);

  const handleDownloadAudit = useCallback(async () => {
    const download = await requestSimpleArtifact({ type: 'simple-download', artifact: 'audit' });
    if (!download) return;
    downloadFile(download.filename, download.bytes, download.mime);
    showToast(t('Downloaded {filename}.', { filename: download.filename }));
  }, [requestSimpleArtifact, showToast, t]);

  const navigateTool = useCallback((target: string) => {
    setMenuOpen(false);
    if (onOpenAdvanced) {
      onOpenAdvanced(target);
      return;
    }
    window.location.assign(mountSitePath(target, base));
  }, [base, onOpenAdvanced]);

  const pctValue = stepIndex >= 4 ? 100 : stepIndex === 3 ? 96 : stepIndex === 2 ? 78 : stepIndex === 1 ? 48 : 20;

  return (
    <div className="p1-shell" data-simple-home="true" data-phase={phase}>
      <header className="p1-head">
        <div className="p1-wrap">
          <a className="p1-brand" href={mountSitePath('/', base)}>
            <span className="p1-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
                <path d="M3.5 9.5h17M9.5 9.5V20" />
                <path d="m13 15 1.6 1.6L18 13.2" />
              </svg>
            </span>
            <span>{t('Fix Store Import Errors')}</span>
          </a>

          <span className="p1-spacer" />

          <nav className="p1-head-nav" aria-label={t('More Tools')}>
          <div className="p1-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="p1-ghost"
              data-testid="p1-more-tools-btn"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => {
                setLangOpen(false);
                setMenuOpen(open => !open);
              }}
            >
              <span>{t('More Tools')}</span>
              <span className="p1-chev" aria-hidden="true">▾</span>
            </button>
            {menuOpen ? (
              <div className="p1-menu" role="menu" data-testid="p1-more-tools-menu">
                <button type="button" role="menuitem" className="p1-menu-item" onClick={() => navigateTool('/#task=sheet-diff')}>
                  <span className="p1-mi" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M8 4v16M16 4v16M3 9h5M16 15h5" />
                    </svg>
                  </span>
                  <span className="p1-menu-copy">
                    <b>{t('Compare old and new sheets')}</b>
                    <small>{t('Spot price changes, dropped leading zeros, and new products')}</small>
                  </span>
                </button>
                <button type="button" role="menuitem" className="p1-menu-item" onClick={() => navigateTool('/#task=alt-text-audit')}>
                  <span className="p1-mi" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <circle cx="9" cy="10" r="1.6" />
                      <path d="m21 16-5-5-9 9" />
                    </svg>
                  </span>
                  <span className="p1-menu-copy">
                    <b>{t('Fill missing product image notes')}</b>
                    <small>{t('Add search-friendly descriptions to product photos in bulk')}</small>
                  </span>
                </button>
                <button type="button" role="menuitem" className="p1-menu-item" onClick={() => navigateTool('/#task=encoding-inspector')}>
                  <span className="p1-mi" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M4 7h11M4 12h16M4 17h8" />
                    </svg>
                  </span>
                  <span className="p1-menu-copy">
                    <b>{t('Fix garbled spreadsheet text')}</b>
                    <small>{t('Turn unreadable Excel characters back into clean text')}</small>
                  </span>
                </button>
                <button type="button" role="menuitem" className="p1-menu-item" onClick={() => navigateTool('/#task=starter-templates')}>
                  <span className="p1-mi" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
                    </svg>
                  </span>
                  <span className="p1-menu-copy">
                    <b>{t('Get clean starter sheets')}</b>
                    <small>{t('Download ready-to-import blank templates for major stores')}</small>
                  </span>
                </button>
                <hr />
                <div className="p1-mh">{t('For technical staff')}</div>
                <button
                  type="button"
                  role="menuitem"
                  className="p1-menu-item"
                  onClick={() => window.location.assign(mountSitePath(
                    locale === 'en'
                      ? '/shopify-price-update-diff#task=supplier-mapper'
                      : `/shopify-price-update-diff?lang=${locale}#task=supplier-mapper`,
                    base,
                  ))}
                >
                  <span className="p1-mi" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M4 7h6M14 7h6M4 17h6M14 17h6M10 7l4 10M10 17l4-10" />
                    </svg>
                  </span>
                  <span className="p1-menu-copy">
                    <b>{t('Save or reuse supplier column rules')}</b>
                    <small>{t('Skip re-mapping columns the next time the same supplier sends a sheet')}</small>
                  </span>
                </button>
                <button type="button" role="menuitem" className="p1-menu-item" onClick={() => navigateTool('/#task=cli-recipe')}>
                  <span className="p1-mi" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="m5 8 4 4-4 4M12 17h7" />
                    </svg>
                  </span>
                  <span className="p1-menu-copy">
                    <b>{t('Generate local batch script')}</b>
                    <small>{t('Build a command-line script to run thousands of rows offline')}</small>
                  </span>
                </button>
                <button type="button" role="menuitem" className="p1-menu-item" onClick={() => navigateTool('/?mode=advanced')}>
                  <span className="p1-mi" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
                      <circle cx="16" cy="7" r="2" />
                      <circle cx="10" cy="17" r="2" />
                    </svg>
                  </span>
                  <span className="p1-menu-copy">
                    <b>{t('Open full pro workspace')}</b>
                    <small>{t('Switch to all 26 accounting, pricing, and bulk catalog modules')}</small>
                  </span>
                </button>
              </div>
            ) : null}
          </div>

          <div className="p1-lang-wrap" ref={langRef} data-testid="locale-switcher-header">
            <button
              type="button"
              className="p1-lang-btn"
              data-testid="p1-lang-trigger"
              aria-label={t('Interface language')}
              aria-haspopup="menu"
              aria-expanded={langOpen}
              onClick={() => {
                setMenuOpen(false);
                setLangOpen(open => !open);
              }}
              onKeyDown={event => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  setMenuOpen(false);
                  setLangOpen(true);
                  const pickLast = event.key === 'ArrowUp';
                  window.requestAnimationFrame(() => {
                    const items = langRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
                    if (items?.length) items[pickLast ? items.length - 1 : 0]?.focus();
                  });
                }
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
              </svg>
              <span lang={selected}>{UI_LOCALES[selected]}</span>
              <span className="p1-chev" aria-hidden="true">▾</span>
            </button>
            {langOpen ? (
              <div
                className="p1-lang-menu"
                role="menu"
                data-testid="p1-lang-menu"
                onKeyDown={event => {
                  const items = Array.from(
                    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
                  );
                  if (!items.length) return;
                  const idx = items.indexOf(document.activeElement as HTMLButtonElement);
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    items[(idx + 1 + items.length) % items.length]?.focus();
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    items[(idx - 1 + items.length) % items.length]?.focus();
                  } else if (event.key === 'Home') {
                    event.preventDefault();
                    items[0]?.focus();
                  } else if (event.key === 'End') {
                    event.preventDefault();
                    items[items.length - 1]?.focus();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    setLangOpen(false);
                    langRef.current?.querySelector<HTMLButtonElement>('[data-testid="p1-lang-trigger"]')?.focus();
                  }
                }}
              >
                {LOCALE_ORDER.map(code => (
                  <button
                    key={code}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected === code}
                    lang={code}
                    className="p1-lang-opt"
                    onClick={() => chooseLocale(code)}
                  >
                    <span>{UI_LOCALES[code]}</span>
                    {selected === code ? <span className="p1-lang-check" aria-hidden="true">✓</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          </nav>
        </div>
      </header>

      <main className="p1-main">
        {/* State 1: Idle Dropzone (always mounted while idle; <input type="file"> stays identical DOM node on hydration) */}
        <section className="p1-stage" hidden={phase !== 'idle'} aria-label={t('Fix Store Import Errors')}>
          <h1>{t('Drop in a broken product sheet. We fix what’s safe to fix.')}</h1>
          <p className="p1-sub">{t('Anything we can’t fix gets an exact row number. We never guess.')}</p>

          <label
            className="p1-drop"
            data-dragging={dragging ? 'true' : undefined}
            onDragOver={event => {
              if (!event.dataTransfer.types.includes('Files')) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'copy';
              setDragging(true);
            }}
            onDragLeave={event => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                setDragging(false);
              }
            }}
            onDrop={handleDrop}
          >
            <input
              type="file"
              className="sr-only"
              accept={ACCEPT_EXTENSIONS}
              aria-label={t('Choose CSV or Excel file')}
              onChange={event => {
                const input = event.currentTarget;
                if (input.files?.length) void handleUserFiles(input.files);
                input.value = '';
              }}
            />
            <span className="p1-drop-in">
              <span className="p1-up" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5" />
                  <path d="M4 14.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.5" />
                </svg>
              </span>
              <span className="p1-drop-t">
                {selected === 'ar' ? (
                  <>أسقط ملف <bdi dir="ltr">Excel (.xlsx/.xls)</bdi> أو <bdi dir="ltr">CSV</bdi> أو <bdi dir="ltr">TSV</bdi></>
                ) : (
                  t('Drop Excel (.xlsx/.xls), CSV, or TSV')
                )}
              </span>
              <span className="p1-drop-s">
                {t('No format prep needed —')} <u>{t('browse your files')}</u>
              </span>
              <span className="p1-local">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="5" y="11" width="14" height="9" rx="2" />
                  <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                </svg>
                <span>{t('Processed on this device. Nothing is uploaded.')}</span>
              </span>
            </span>
          </label>

          <div className="p1-below">
            <button
              type="button"
              className="p1-btn p1-btn-secondary p1-btn-sample"
              data-testid="p1-sample-btn"
              onClick={() => void runSample('block', true)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 4v16l13-8z" />
              </svg>
              <span>{t('No file? Try a sample. Results in 3 seconds')}</span>
            </button>
            <span className="p1-works" data-testid="p1-works-with">
              {t('Works with')} <b><bdi dir="ltr">{WORKS_WITH_BY_LOCALE[selected]}</bdi></b>
            </span>
          </div>

          {fileError ? <p className="p1-alert" role="alert">{t(fileError)}</p> : null}
        </section>

        {/* State 2: Processing (<100ms instant live steps) */}
        {phase === 'processing' && pendingFile ? (
          <section className="p1-stage" aria-live="polite" data-testid="p1-processing">
            <div className="p1-proc">
              <div className="p1-proc-f">
                <span className="p1-fic" aria-hidden="true">{fileBadge(pendingFile.filename)}</span>
                <div className="p1-proc-meta">
                  <b><bdi className="p1-ltr">{pendingFile.filename}</bdi></b>
                  {pendingFile.bytes.byteLength > 0 ? (
                    <small><bdi className="p1-ltr">{formatFileSize(pendingFile.bytes.byteLength)}</bdi></small>
                  ) : null}
                </div>
                <span className="p1-pct p1-num"><bdi className="p1-ltr">{pctValue}%</bdi></span>
              </div>
              <div className="p1-track" aria-hidden="true">
                <span className="p1-track-fill" data-step={Math.min(stepIndex, 4)} />
              </div>
              <ol className="p1-steps">
                {PROCESS_STEPS.map((label, idx) => {
                  const state = stepIndex > idx ? 'done' : stepIndex === idx ? 'run' : 'idle';
                  return (
                    <li key={label} data-state={state}>
                      <span className="p1-sic" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m5 12.5 4.5 4.5L19 7.5" />
                        </svg>
                      </span>
                      <span>{t(label)}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        ) : null}

        {/* State 3: Real Two-Tier Triage Result */}
        {phase === 'result' && result ? (
          <section className="p1-result" data-testid="p1-result" data-status={result.status} aria-live="polite" aria-busy={changingWorksheet || undefined}>
            <div className="p1-banner">
              <span className="p1-bic" data-tone={result.status === 'pass' ? 'ok' : 'warn'} aria-hidden="true">
                {result.status === 'pass' ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 8v5M12 16.5h.01" />
                    <path d="M10.3 4.2 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
                  </svg>
                )}
              </span>

              <div className="p1-banner-copy">
                <h2>
                  {result.status === 'blocked'
                    ? result.fixedCount > 0
                      ? t(result.blockedRowCount === 1
                        ? '{fixed} issues fixed. 1 row needs a look in your original file.'
                        : '{fixed} issues fixed. {blocked} rows need a look in your original file.', {
                          fixed: result.fixedCount,
                          blocked: result.blockedRowCount,
                        })
                      : t(result.blockedRowCount === 1
                        ? 'No automatic changes needed. 1 row needs a look in your original file.'
                        : 'No automatic changes needed. {blocked} rows need a look in your original file.', {
                          blocked: result.blockedRowCount,
                        })
                    : result.fixedCount > 0
                      ? t('All {fixed} issues fixed. Ready to import.', { fixed: result.fixedCount })
                      : t('All {rows} rows passed checks. Ready to import.', { rows: result.rowCount })}
                </h2>

                <div className="p1-meta">
                  <span><bdi className="p1-ltr">{result.filename}</bdi></span>
                  <span aria-hidden="true">·</span>
                  {activeSheet ? (
                    <span data-testid="p3-worksheet-dimensions">
                      {t('{rows} worksheet rows · {columns} columns', { rows: activeSheet.rowCount, columns: activeSheet.columnCount })}
                    </span>
                  ) : <span>{t('{rows} rows', { rows: result.rowCount })}</span>}
                  <label className="p1-format-pill">
                    <span>{t('Auto-detected format')}:</span>
                    <select
                      data-testid="p1-format-select"
                      aria-label={t('Store format')}
                      value={result.platform}
                      disabled={resultActionsDisabled}
                      onChange={event => changeFormat(event.currentTarget.value as SimplePlatformKind)}
                    >
                      {PLATFORM_ORDER_BY_LOCALE[selected].map(value => (
                        <option key={value} value={value}>{t(PLATFORM_LABELS[value])}</option>
                      ))}
                    </select>
                  </label>
                  {result.worksheets.length > 1 ? (
                    <label className="p1-format-pill" style={{ maxInlineSize: '100%' }}>
                      <span>{t('Change worksheet')}:</span>
                      <select
                        data-testid="p1-sheet-select"
                        aria-label={t('Visible worksheet')}
                        value={worksheet ?? result.activeWorksheet ?? result.worksheets[0]}
                        style={{ minInlineSize: 0 }}
                        onChange={event => changeWorksheet(event.currentTarget.value)}
                      >
                        {result.worksheets.map(name => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </select>
                    </label>
                  ) : activeSheet ? <bdi>{activeSheet.name}</bdi> : null}
                  {result.worksheets.length > 1 && activeSheet?.name === result.recommendedWorksheet && !changingWorksheet ? (
                    <span data-testid="p3-worksheet-recommended">{t('Recommended worksheet')}</span>
                  ) : null}
                </div>
              </div>

              {sampleMode !== null ? (
                <div className="p1-sample-toggle">
                  <span>{t('Sample')}</span>
                  <div className="p1-seg">
                    <button
                      type="button"
                      data-testid="p1-sample-block"
                      aria-pressed={sampleMode === 'block'}
                      onClick={() => void runSample('block', false)}
                    >
                      {t('With damaged rows')}
                    </button>
                    <button
                      type="button"
                      data-testid="p1-sample-pass"
                      aria-pressed={sampleMode === 'pass'}
                      onClick={() => void runSample('pass', false)}
                    >
                      {t('All fixable')}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="p1-tri">
              {/* Tier 1 Card: Fixed Automatically */}
              <div className="p1-tcard fix" data-testid="p1-tier-fixed">
                <div className="p1-thead">
                  <span className="p1-ticon" aria-hidden="true">✓</span>
                  <h3>{t('Fixed automatically')}</h3>
                  <span className="p1-cnt p1-num">{result.fixedCount}</span>
                </div>
                {result.fixedGroups.length > 0 ? (
                  <ul className="p1-tlist">
                    {result.fixedGroups.map(group => (
                      <li key={group.code}>
                        <span className="p1-x p1-num"><bdi className="p1-ltr">×{group.count}</bdi></span>
                        <div className="p1-item-copy">
                          <b>{t(FIX_LABELS[group.labelKey], { count: group.count })}</b>
                          {group.before !== undefined && group.after !== undefined && group.labelKey !== 'encoding-utf8-bom' ? (
                            <small>
                              <code dir="ltr">{group.before}</code>{' '}
                              <span className="p1-arr" aria-hidden="true">→</span>{' '}
                              <code dir="ltr">{group.after}</code>
                            </small>
                          ) : group.token && group.labelKey !== 'encoding-utf8-bom' ? (
                            <small>
                              {group.labelKey === 'sku-leading-zero'
                                ? t('{token} kept as text', { token: group.token })
                                : <code dir="ltr">{group.token}</code>}
                            </small>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="p1-empty">
                    <span>{t('All {rows} rows passed the import check.', { rows: result.rowCount })}</span>
                  </div>
                )}
              </div>

              {/* Tier 2 Card: Check in Original File + Inline Self-Service Repair */}
              <div className={result.blockingItems.length > 0 ? 'p1-tcard blk' : 'p1-tcard blk clear'} data-testid="p1-tier-blocked">
                <div className="p1-thead">
                  <span className="p1-ticon" aria-hidden="true">{result.blockingItems.length > 0 ? '!' : '✓'}</span>
                  <h3>{t('Check in your original file')}</h3>
                  <span className="p1-cnt p1-num">{result.blockingItems.length}</span>
                </div>

                {result.blockingItems.length > 0 ? (
                  <>
                    <p className="p1-tsub">{t('This data is missing or damaged. We won’t guess it for you.')}</p>
                    <ul className="p1-tlist">
                      {result.blockingItems.slice(0, 50).map(item => (
                        <li key={item.id} data-testid="p1-blocker-row">
                          <span className="p1-rowno p1-num">{t('Row {count}', { count: item.row })}</span>
                          <div className="p1-item-copy">
                            <div className="p1-item-title-row">
                              <b>{t(BLOCKER_TITLES[item.titleKey])}</b>
                              {item.canEdit ? (
                                <label className="p1-inline-label" htmlFor={`p1-inline-${item.id}`}>
                                  <span className="p1-col-chip">{item.column}</span>
                                  <span className="p1-req-badge" data-testid="p1-req-badge">
                                    <span className="p1-req-star" aria-hidden="true">*</span>
                                    <span>{t('Required')}</span>
                                  </span>
                                </label>
                              ) : null}
                            </div>
                            <small>
                              {item.rawToken ? <><code dir="ltr">{item.rawToken}</code> · </> : null}
                              {formatBlockerDetail(item)}
                            </small>
                            {item.canEdit || item.canSkip ? (
                              <div className="p1-inline-wrap">
                                <div className="p1-inline-fix">
                                  {item.canEdit ? (
                                    <>
                                      <input
                                        id={`p1-inline-${item.id}`}
                                        type="text"
                                        disabled={resultActionsDisabled}
                                        required
                                        aria-required="true"
                                        aria-invalid={inlineErrors[item.id] ? 'true' : undefined}
                                        className="p1-inline-input"
                                        data-empty={!(draftValues[item.id] ?? '').trim() || inlineErrors[item.id] ? 'true' : undefined}
                                        placeholder={item.suggestedFix ?? t('Enter fixed value')}
                                        value={draftValues[item.id] ?? ''}
                                        onChange={event => {
                                          const val = event.currentTarget.value;
                                          setDraftValues(prev => ({ ...prev, [item.id]: val }));
                                          if (inlineErrors[item.id]) {
                                            setInlineErrors(prev => {
                                              const next = { ...prev };
                                              delete next[item.id];
                                              return next;
                                            });
                                          }
                                        }}
                                        onKeyDown={event => {
                                          if (event.key === 'Enter') {
                                            event.preventDefault();
                                            applyInlineEdit(item);
                                          }
                                        }}
                                      />
                                      <button
                                        type="button"
                                        className="p1-inline-apply"
                                        data-testid="p1-inline-apply"
                                        disabled={resultActionsDisabled}
                                        onClick={() => applyInlineEdit(item)}
                                      >
                                        {t('Apply')}
                                      </button>
                                    </>
                                  ) : null}
                                  {item.canSkip ? (
                                    <button
                                      type="button"
                                      className="p1-inline-skip"
                                      data-testid="p1-inline-skip"
                                    disabled={resultActionsDisabled}
                                      onClick={() => skipBlockerRow(item)}
                                    >
                                      {t('Skip row')}
                                    </button>
                                  ) : null}
                                </div>
                                {inlineErrors[item.id] ? (
                                  <p className="p1-inline-err" role="alert" data-testid="p1-inline-err">
                                    {t(inlineErrors[item.id])}
                                  </p>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <div className="p1-empty">
                    <b>{t('Nothing to check')}</b>
                    <span>{t('All {rows} rows passed the import check.', { rows: result.rowCount })}</span>
                  </div>
                )}

                {history.length > 0 ? (
                  <div className="p1-undo-bar">
                    <button type="button" className="p1-ghost" data-testid="p1-undo-btn" disabled={resultActionsDisabled} onClick={undoLastChange}>
                      {t('Undo last edit')}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Action Bar: Single Primary Button + Colleague/Format Companion */}
            <div className="p1-actbar">
              <p>
                {result.status === 'pass'
                  ? t('Clean format ready for Excel and direct store upload.')
                  : t('Fix rows directly above, or export a red-marked Excel sheet for a colleague.')}
              </p>
              <div className="p1-act-group">
                <button type="button" className="p1-ghost" data-testid="p1-restart-btn" onClick={resetToIdle}>
                  {t('Use another file')}
                </button>
                {result.status === 'pass' && result.hasFixedXlsx ? (
                  <button
                    type="button"
                    className="p1-btn p1-btn-secondary"
                    data-testid="p1-download-xlsx"
                    disabled={resultActionsDisabled}
                    onClick={handleDownloadFixedXlsx}
                  >
                    {t('Download Excel (.xlsx)')}
                  </button>
                ) : null}
                {result.status === 'blocked' ? (
                  <button
                    type="button"
                    className="p1-btn p1-btn-secondary"
                    data-testid="p1-copy-checklist"
                    disabled={resultActionsDisabled}
                    data-copied={copiedChecklist ? 'true' : undefined}
                    onClick={() => void handleCopyChecklist()}
                  >
                    {t('Copy text checklist')}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="p1-btn p1-btn-primary"
                  data-testid="p1-primary-action"
                  disabled={resultActionsDisabled}
                  onClick={() => void handlePrimaryAction()}
                >
                  {result.status === 'pass' ? (
                    <>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14" />
                      </svg>
                      <span>{t('Download fixed CSV')}</span>
                    </>
                  ) : (
                    <>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14" />
                      </svg>
                      <span>{t('Export Red-Marked Review Sheet (.xlsx)')}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Collapsible Plain-Language Advanced Options (button+region — zero non-FAQ <details> inside <main>!) */}
            <div className="p1-adv" data-testid="p1-advanced-drawer">
              <button
                type="button"
                className="p1-adv-trigger"
                aria-expanded={advOpen}
                aria-controls="p1-adv-panel"
                onClick={() => setAdvOpen(open => !open)}
              >
                <span className="p1-tw" data-open={advOpen ? 'true' : undefined} aria-hidden="true">▸</span>
                <span>{t('Advanced')}</span>
              </button>
              {advOpen ? (
                <div id="p1-adv-panel" role="region" aria-label={t('Advanced')} className="p1-adv-body">
                  {result.hasOriginal ? (
                    <button type="button" className="p1-adv-action" data-testid="p1-adv-rollback" disabled={resultActionsDisabled} onClick={handleDownloadRollback}>
                      <span className="p1-adv-head">
                        <span>{t('Original unmodified file')}</span>
                      </span>
                      <span className="p1-adv-desc">
                        {t('Download the original file as uploaded, including its Excel sheets and formulas.')}
                      </span>
                    </button>
                  ) : null}
                  <button type="button" className="p1-adv-action" onClick={() => navigateTool('/#task=sheet-diff')}>
                    <span className="p1-adv-head">
                      <span>{t('Cell-by-cell comparison')}</span>
                    </span>
                    <span className="p1-adv-desc">
                      {t('Compare two price or catalog files side by side and spot stripped leading zeros.')}
                    </span>
                  </button>
                  <button type="button" className="p1-adv-action" data-testid="p1-adv-audit" disabled={resultActionsDisabled} onClick={() => void handleDownloadAudit()}>
                    <span className="p1-adv-head">
                      <span>{t('Download verification log')}</span>
                    </span>
                    <span className="p1-adv-desc">
                      {t('Keep row-by-row change details for technical troubleshooting')}
                    </span>
                  </button>
                  <button type="button" className="p1-adv-action" onClick={() => navigateTool('/?mode=advanced')}>
                    <span className="p1-adv-head">
                      <span>{t('Open full pro workspace')}</span>
                    </span>
                    <span className="p1-adv-desc">
                      {t('Switch to all 26 accounting, pricing, and bulk catalog modules')}
                    </span>
                  </button>
                  <p className="p1-adv-note">{t('All optional — you don’t need any of these to download your fixed sheet.')}</p>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Below-the-Fold Quiet SEO FAQ (keeps SSR 1:1 with FAQPage JSON-LD while localizing ZH/AR cleanly on client) */}
        {copy?.homeFaq?.length ? (
          <section className="p1-faq site-faq" aria-labelledby="faq-heading">
            <h2 id="faq-heading">{t('Frequently asked questions')}</h2>
            <div className="p1-faq-list">
              {copy.homeFaq.map(({ question, answer }) => (
                <details key={question}><summary>{question}</summary><p>{answer}</p></details>
              ))}
            </div>
          </section>
        ) : faqItems ? (
          <section className="p1-faq site-faq" aria-labelledby="faq-heading">
            <h2 id="faq-heading">{t('Frequently asked questions')}</h2>
            <div className="p1-faq-list">
              {faqItems.map(({ question, answer }) => (
                <details key={question}><summary>{question}</summary><p>{answer}</p></details>
              ))}
            </div>
          </section>
        ) : faqHtml ? (
          <section className="p1-faq site-faq" aria-labelledby="faq-heading">
            <h2 id="faq-heading">{t('Frequently asked questions')}</h2>
            <div className="p1-faq-list" dangerouslySetInnerHTML={{ __html: faqHtml }} />
          </section>
        ) : null}
      </main>

      <footer className="p1-foot">
        <div className="p1-wrap">
          <span>{t('ImportMedic · Local store sheet repair')}</span>
          <button
            ref={shortcutsButton}
            type="button"
            className="p1-foot-btn"
            data-testid="shortcuts-open"
            aria-haspopup="dialog"
            aria-keyshortcuts={characterKeys ? '?' : undefined}
            onClick={event => setShortcutOrigin(event.currentTarget)}
          >
            {t('Shortcuts (?)')}
          </button>
          {page.footerLinks?.map(({ path, label }) => (
            <a href={mountSitePath(path, base)} key={path}>
              {copy?.auditLinks[path] ?? label}
            </a>
          ))}
        </div>
      </footer>

      {toast ? (
        <div className="p1-toast" role="status" aria-live="polite">
          <span className="p1-toast-dot" aria-hidden="true">✓</span>
          <span>{toast}</span>
        </div>
      ) : null}

      {shortcutOrigin ? (
        <Suspense>
          <ShortcutsDialog
            priceStudio={false}
            characterKeys={characterKeys}
            onChangeCharacterKeys={setCharacterKeys}
            origin={shortcutOrigin}
            fallbackOrigin={shortcutsButton}
            onClose={() => setShortcutOrigin(undefined)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
