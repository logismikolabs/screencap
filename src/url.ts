import type { ViewportConfig } from './types.js';
import { VIEWPORT_PRESETS } from './types.js';

export interface NormalizeUrlOptions {
  stripQuery?: boolean;
  stripHash?: boolean;
}

const NON_PAGE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.avif',
  '.pdf', '.zip', '.tar', '.gz', '.rar', '.7z',
  '.mp4', '.webm', '.mp3', '.wav', '.ogg',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.css', '.js', '.mjs', '.map', '.json', '.xml', '.txt', '.csv',
]);

/**
 * Normalize a URL string relative to an optional base URL.
 * Returns `null` if the URL is invalid or uses a non-HTTP(S) protocol (e.g. `mailto:`, `javascript:`).
 */
export function normalizeUrl(
  rawUrl: string,
  baseUrl?: string,
  options: NormalizeUrlOptions = {},
): string | null {
  const { stripQuery = false, stripHash = true } = options;

  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  if (stripHash) {
    parsed.hash = '';
  }
  if (stripQuery) {
    parsed.search = '';
  }

  // Normalize trailing slash on non-root paths so `/about/` and `/about` deduplicate cleanly,
  // while keeping `/` intact.
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }

  return parsed.toString();
}

/**
 * Check whether `candidateUrl` shares the same origin (scheme + host + port) as `baseUrl`.
 */
export function isSameOrigin(candidateUrl: string, baseUrl: string): boolean {
  try {
    return new URL(candidateUrl).origin === new URL(baseUrl).origin;
  } catch {
    return false;
  }
}

/**
 * Check whether a URL likely points to a static asset rather than an HTML page.
 */
export function isLikelyAssetUrl(rawUrl: string): boolean {
  try {
    const pathname = new URL(rawUrl).pathname.toLowerCase();
    const lastDot = pathname.lastIndexOf('.');
    if (lastDot === -1) return false;
    const ext = pathname.slice(lastDot);
    return NON_PAGE_EXTENSIONS.has(ext);
  } catch {
    return false;
  }
}

/**
 * Convert a simple glob pattern (supporting `*`, `**`, and `?`) to a RegExp.
 */
export function globToRegExp(pattern: string): RegExp {
  let regex = '^';
  let source = pattern;
  let optionalTail = '';
  if (source.endsWith('/**')) {
    source = source.slice(0, -3);
    optionalTail = '(?:/.*)?';
  }
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '*') {
      if (source[i + 1] === '*') {
        regex += '.*';
        i += 2;
        continue;
      }
      regex += '[^/]*';
    } else if (ch === '?') {
      regex += '[^/]';
    } else if ('\\^$.|+()[]{}'.includes(ch)) {
      regex += `\\${ch}`;
    } else {
      regex += ch;
    }
    i += 1;
  }
  regex += `${optionalTail}$`;
  return new RegExp(regex);
}

function matchesPattern(url: string, pattern: string | RegExp): boolean {
  if (pattern instanceof RegExp) {
    pattern.lastIndex = 0;
    return pattern.test(url);
  }
  const re = globToRegExp(pattern);
  if (re.test(url)) return true;

  // Also allow glob patterns like "/blog/**" or "blog/**" to match against pathname+search.
  try {
    const parsed = new URL(url);
    const pathAndSearch = `${parsed.pathname}${parsed.search}`;
    return re.test(pathAndSearch) || re.test(pathAndSearch.replace(/^\//, ''));
  } catch {
    return false;
  }
}

/**
 * Check if a URL passes optional `include` and `exclude` filters.
 */
export function matchesUrlFilters(
  url: string,
  include?: Array<string | RegExp>,
  exclude?: Array<string | RegExp>,
): boolean {
  if (exclude && exclude.some((pattern) => matchesPattern(url, pattern))) {
    return false;
  }
  if (include && include.length > 0) {
    return include.some((pattern) => matchesPattern(url, pattern));
  }
  return true;
}

/**
 * Build a filesystem-safe filename for a captured screenshot.
 */
export function buildScreenshotFilename(
  url: string,
  viewportName: string,
  format: 'png' | 'jpeg',
  customName?: string,
): string {
  const safeViewport = sanitizeSegment(viewportName || 'default');
  if (customName) {
    return `${sanitizeSegment(customName)}--${safeViewport}.${format}`;
  }

  let stem = 'index';
  try {
    const parsed = new URL(url);
    const pathPart = parsed.pathname === '/' ? 'index' : parsed.pathname.replace(/^\/+|\/+$/g, '');
    const queryPart = parsed.search ? `_${parsed.search.slice(1)}` : '';
    stem = sanitizeSegment(`${pathPart}${queryPart}`) || 'index';
  } catch {
    stem = sanitizeSegment(url) || 'page';
  }

  // Keep filename length well within OS path limits.
  if (stem.length > 120) {
    stem = stem.slice(0, 120);
  }

  return `${stem}--${safeViewport}.${format}`;
}

function sanitizeSegment(value: string): string {
  return value
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
}

/**
 * Resolve viewport names or config objects into concrete `ViewportConfig` entries.
 */
export function resolveViewports(
  viewports?: Array<ViewportConfig | keyof typeof VIEWPORT_PRESETS>,
): ViewportConfig[] {
  if (!viewports || viewports.length === 0) {
    return [VIEWPORT_PRESETS.desktop];
  }
  return viewports.map((vp) => {
    if (typeof vp === 'string') {
      const preset = VIEWPORT_PRESETS[vp];
      if (!preset) {
        throw new Error(
          `Unknown viewport preset "${vp}". Valid presets: ${Object.keys(VIEWPORT_PRESETS).join(', ')}.`,
        );
      }
      return { ...preset };
    }
    if (!Number.isFinite(vp.width) || vp.width <= 0 || !Number.isFinite(vp.height) || vp.height <= 0) {
      throw new Error(`Invalid viewport "${vp.name}": width and height must be positive numbers.`);
    }
    return vp;
  });
}
