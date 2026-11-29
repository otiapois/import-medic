export function normalizeSiteBase(value?: string): string;
export function mountSitePath(path: string, base: string): string;
export function unmountSitePath(pathname: string, base: string): string;
export function canonicalSiteUrl(path: string, base: string, origin: URL): string;
