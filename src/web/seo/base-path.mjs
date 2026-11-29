export function normalizeSiteBase(value) {
  const base = value?.trim() || '/';
  if (base === '/') return base;

  const path = base.replace(/^\//, '').replace(/\/$/, '');
  if (path.split('/').some(part => !/^[\w.~-]+$/.test(part) || part === '.' || part === '..')) {
    throw new Error('VITE_BASE must be a site pathname such as /import-medic/');
  }
  return `/${path}/`;
}

export function mountSitePath(path, base) {
  if (base === '/') return path;

  const suffixAt = path.search(/[?#]/);
  const pathname = suffixAt < 0 ? path : path.slice(0, suffixAt);
  const suffix = suffixAt < 0 ? '' : path.slice(suffixAt);
  const route = pathname.slice(1).replace(/\/$/, '');
  return route ? `${base}${route}/${suffix}` : base + suffix;
}

export function unmountSitePath(pathname, base) {
  if (pathname === base.slice(0, -1)) return '/';
  return pathname.startsWith(base) ? pathname.slice(base.length - 1) : pathname;
}

export function canonicalSiteUrl(path, base, origin) {
  return new URL(mountSitePath(path, base), origin).href;
}
