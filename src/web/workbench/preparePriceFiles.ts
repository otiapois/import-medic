import { lazy } from 'react';
import type { StorePlatform, WorkspaceProfile } from '../../core/shopify-price-diff/workspace-profile';
import type { SupplierMeta, WorkerProgress } from '../../core/worker/protocol';
import type { WorkbenchWorker } from '../worker/client';
import type { LoadedSupplier, PreparedFiles, PreparedSupplier, RecipeLoad, LocalFile, SupplierInput, PriceStudioCache, ReviewSource } from './PriceDiffWorkbench';
import { recipeRemapping } from './supplierRecipe';
import { withWorkspaceDefaults } from './workspace-defaults';

export const PreparedPriceReview = lazy(() => import('./PriceDiffReview').then(({ PriceDiffReview }) => ({ default: PriceDiffReview })));

const EMPTY_RECIPE: RecipeLoad = { recipe: null, recipeErrors: [] };
const worksheetNames = (supplier: SupplierMeta) => supplier.sheetNames ?? supplier.sheets.map(({ name }) => name);

export async function preparePriceFiles({ worker, progress: update, isCurrent }: {
  worker: WorkbenchWorker;
  progress: (value: WorkerProgress) => void;
  isCurrent: () => boolean;
}, { baselineFile, bomFile, supplierInputs }: {
  baselineFile?: LocalFile;
  bomFile?: LocalFile;
  supplierInputs: Readonly<Record<string, SupplierInput>>;
}, platform: StorePlatform, loaded: { current: PriceStudioCache | null }, imported: { current: WeakMap<File, RecipeLoad> }): Promise<PreparedFiles> {
  const entries = Object.entries(supplierInputs);
  if (loaded.current?.worker !== worker) {
    const [baseline, bom] = await Promise.all([
      baselineFile ? worker.request({ type: 'loadBaseline', file: baselineFile.file, platform }, update) : undefined,
      bomFile ? worker.request({ type: 'loadBom', file: bomFile.file }, update) : undefined,
    ]);
    if (!isCurrent()) throw new Error('The price files changed.');
    loaded.current = { worker, baseline, bom, suppliers: new Map() };
  }
  const { baseline, bom, suppliers } = loaded.current;
  const details = await Promise.all(entries.map(async ([supplierId, { file, sheetChoice, recipeFile }]): Promise<[string, PreparedSupplier]> => {
    let recipeLoad = recipeFile ? imported.current.get(recipeFile) : undefined;
    if (recipeFile && !recipeLoad) {
      const response = await worker.request({ type: 'loadRecipe', file: recipeFile }, update);
      recipeLoad = response.ok
        ? { recipe: response.value, recipeErrors: [] }
        : { recipe: null, recipeErrors: response.diagnostics.map(({ message }) => message) };
      imported.current.set(recipeFile, recipeLoad);
    }
    const recipeDetails = recipeLoad ?? EMPTY_RECIPE;
    const { recipe, recipeErrors } = recipeDetails;
    const recipeWorksheet = recipe?.version === 6 ? recipe.selectedSheet : undefined;
    // Older recipes addressed the original indexed worksheet list.
    const firstVisibleSheet = recipe && recipe.version !== 6 && recipe.sheetName !== null && sheetChoice === undefined ? undefined : true;
    let supplier: SupplierMeta | undefined;
    if (file) {
      const cached = suppliers.get(supplierId);
      const previous = cached?.file === file.file ? cached : undefined;
      let requested = sheetChoice ?? (previous && recipeWorksheet && worksheetNames(previous.meta).includes(recipeWorksheet) ? recipeWorksheet : undefined);
      if (previous && previous.sheetName === requested && previous.firstVisibleSheet === firstVisibleSheet) {
        supplier = previous.meta;
      } else {
        suppliers.delete(supplierId);
        if (!isCurrent()) throw new Error('The supplier worksheet changed.');
        supplier = await worker.request({ type: 'loadSupplier', supplierId, file: file.file, sheetName: requested, firstVisibleSheet }, update);
        if (!isCurrent()) throw new Error('The supplier worksheet changed.');
        // A recipe can be loaded before the workbook. Discover the names before requesting its exact sheet.
        if (requested === undefined && recipeWorksheet && worksheetNames(supplier).includes(recipeWorksheet)) {
          requested = recipeWorksheet;
          supplier = await worker.request({ type: 'loadSupplier', supplierId, file: file.file, sheetName: requested }, update);
          if (!isCurrent()) throw new Error('The supplier worksheet changed.');
        }
        suppliers.set(supplierId, { file: file.file, sheetName: requested, firstVisibleSheet, meta: supplier });
      }
    }
    if (!baseline || !supplier?.sheets.length || supplier.issues.some(({ blocking }) => blocking)) {
      return [supplierId, { supplier, ...recipeDetails }];
    }
    const applied = recipe ? await worker.request({
      type: 'applyRecipe',
      supplierId,
      sheetIndex: 0,
      recipe: sheetChoice === undefined ? recipe : recipe.version === 6
        ? { ...recipe, sheetName: sheetChoice, selectedSheet: sheetChoice }
        : { ...recipe, sheetName: null },
    }) : null;
    if (!isCurrent()) throw new Error('The supplier worksheet changed.');
    if (applied?.ok && applied.value.supplier && file) {
      supplier = applied.value.supplier;
      suppliers.set(supplierId, { file: file.file, sheetName: supplier.selectedSheet, firstVisibleSheet, meta: supplier });
    }
    const sheetIndex = applied?.ok ? applied.value.sheetIndex : Math.max(0, supplier.sheets.findIndex(({ name }) => name === recipe?.sheetName));
    const diagnostics = applied && !applied.ok ? applied.diagnostics : [];
    const sheetMissing = diagnostics.some(({ field }) => field === 'sheetName');
    const recipeBlocked = diagnostics.some(({ code }) => code === 'unsafe-supplier-sheet' || code === 'unsupported-woo-recipe' || code === 'unsupported-bigcommerce-recipe');
    const remapped = Boolean(recipe?.sheetName && sheetChoice !== undefined && supplier.sheets[sheetIndex].name !== recipe.sheetName);
    const suggestions = await worker.request({ type: 'priceSettings', supplierId, sheetIndex });
    const recovery = recipe && applied && !applied.ok && !recipeBlocked ? recipeRemapping(recipe, supplier.sheets[sheetIndex].headers) : null;
    const selection = applied?.ok ? applied.value.selection : recovery?.selection ?? {
      ...suggestions.selection,
      joinKey: baseline.hasSku && suggestions.skuColumns.length > 0 && suggestions.handleColumns.length > 0 &&
        suggestions.optionColumns[0].length > 0 ? undefined : suggestions.selection.joinKey,
      skuColumn: suggestions.skuColumns.length === 1 ? suggestions.skuColumns[0] : undefined,
      handleColumn: suggestions.handleColumns.length === 1 ? suggestions.handleColumns[0] : undefined,
      optionColumns: suggestions.optionColumns.map((columns) => columns.length === 1 ? columns[0] : null),
      priceColumn: suggestions.priceColumns.length === 1 ? suggestions.priceColumns[0] : undefined,
      confirmed: !suggestions.requiresConfirmation && recipeErrors.length === 0,
    };
    return [supplierId, {
      supplier, ...recipeDetails,
      mapping: {
        sheetIndex, sheetMissing, recipeBlocked, suggestions, selection, remapped,
        diagnostics: diagnostics.map(({ message }) => message),
        missing: recovery?.missing ?? [],
      },
    }];
  }));
  const fileChecksBlocked = Boolean(baseline?.issues.some(({ blocking }) => blocking) ||
    details.some(([, { supplier, mapping }]) => mapping?.sheetMissing || mapping?.recipeBlocked || supplier?.issues.some(({ blocking }) => blocking)));
  return { baseline, bom, suppliers: Object.fromEntries(details), fileChecksBlocked };
}

export function reviewSourcesFor(
  active: PreparedFiles,
  labels: Readonly<Record<string, string>>,
  order: readonly string[],
  profile: WorkspaceProfile | null,
): ReviewSource[] | null {
  const sources: ReviewSource[] = [];
  for (const id of order) {
    const { supplier, mapping, recipe, recipeErrors } = active.suppliers[id];
    if (!supplier || !mapping) return null;
    const { name, headers, issues } = supplier.sheets[mapping.sheetIndex];
    const labelOverride = labels[id]?.trim() || undefined;
    const defaults = profile && !recipe ? { ...mapping, selection: withWorkspaceDefaults(mapping.selection, profile) } : mapping;
    sources.push({ id, label: labelOverride ?? supplier.name.slice(0, 120), labelOverride,
      filename: supplier.name, worksheet: /\.xlsx$/i.test(supplier.name) && !mapping.sheetMissing ? name : undefined,
      mapping: defaults, headers, issues, recipe, recipeErrors });
  }
  return sources;
}
