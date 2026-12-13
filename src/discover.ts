import { chromium, type BrowserContext } from 'playwright';
import { createBrowserContext } from './browser.js';
import type { AuthConfig, DiscoverOptions, ProgressEvent } from './types.js';
import {
  isLikelyAssetUrl,
  isSameOrigin,
  matchesUrlFilters,
  normalizeUrl,
} from './url.js';

export interface ParsedSitemap {
  urls: string[];
  childSitemaps: string[];
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractLocValues(block: string): string[] {
  const results: string[] = [];
  const locRegex = /<loc\b[^>]*>([\s\S]*?)<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = locRegex.exec(block)) !== null) {
    let raw = match[1].trim();
    const cdataMatch = raw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
    if (cdataMatch) {
      raw = cdataMatch[1].trim();
    }
    const decoded = decodeXmlEntities(raw);
    if (decoded) {
      results.push(decoded);
    }
  }
  return results;
}

/**
 * Parse a sitemap.xml or sitemapindex.xml document into page URLs and child sitemap URLs.
 */
export function parseSitemapXml(xml: string): ParsedSitemap {
  const urls: string[] = [];
  const childSitemaps: string[] = [];

  const sitemapBlockRegex = /<sitemap\b[^>]*>([\s\S]*?)<\/sitemap>/gi;
  let sitemapMatch: RegExpExecArray | null;
  while ((sitemapMatch = sitemapBlockRegex.exec(xml)) !== null) {
    childSitemaps.push(...extractLocValues(sitemapMatch[1]));
  }

  const urlBlockRegex = /<url\b[^>]*>([\s\S]*?)<\/url>/gi;
  let urlMatch: RegExpExecArray | null;
  while ((urlMatch = urlBlockRegex.exec(xml)) !== null) {
    urls.push(...extractLocValues(urlMatch[1]));
  }

  // Fallback if <loc> tags appear without standard <url> or <sitemap> wrappers.
  if (urls.length === 0 && childSitemaps.length === 0) {
    urls.push(...extractLocValues(xml));
  }

  return { urls, childSitemaps };
}

/**
 * Extract `Sitemap:` URLs from a `robots.txt` file.
 */
export function parseRobotsSitemaps(robotsTxt: string): string[] {
  const sitemaps: string[] = [];
  for (const line of robotsTxt.split(/\r?\n/)) {
    const match = line.match(/^\s*sitemap\s*:\s*(\S+)/i);
    if (match?.[1]) {
      sitemaps.push(match[1].trim());
    }
  }
  return sitemaps;
}

async function fetchRobotsSitemaps(
  baseUrl: string,
  timeout: number,
  headers?: Record<string, string>,
): Promise<string[]> {
  try {
    const robotsUrl = new URL('/robots.txt', baseUrl).toString();
    const response = await fetch(robotsUrl, {
      headers,
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) return [];
    const text = await response.text();
    return parseRobotsSitemaps(text);
  } catch {
    return [];
  }
}

/**
 * Fetch and parse `sitemap.xml` (and optional `robots.txt` Sitemap directives) for `baseUrl`.
 */
export async function fetchSitemapUrls(
  baseUrl: string,
  options: Pick<
    DiscoverOptions,
    'maxPages' | 'include' | 'exclude' | 'stripQuery' | 'stripHash' | 'robotsTxt' | 'timeout'
  > & { headers?: Record<string, string> } = {},
): Promise<string[]> {
  const {
    maxPages = 100,
    include,
    exclude,
    stripQuery = false,
    stripHash = true,
    robotsTxt = true,
    timeout = 15000,
    headers,
  } = options;

  let rootSitemapUrl: string;
  try {
    rootSitemapUrl = new URL('/sitemap.xml', baseUrl).toString();
  } catch {
    return [];
  }

  const seedSitemaps = [rootSitemapUrl];
  if (robotsTxt) {
    const fromRobots = await fetchRobotsSitemaps(baseUrl, timeout, headers);
    for (const url of fromRobots) {
      const normalized = normalizeUrl(url, baseUrl, { stripQuery: false, stripHash: true });
      if (normalized && isSameOrigin(normalized, baseUrl)) {
        seedSitemaps.push(normalized);
      }
    }
  }

  const discovered = new Set<string>();
  const visitedSitemaps = new Set<string>();

  async function processSitemap(sitemapUrl: string, depth: number): Promise<void> {
    if (depth > 2 || visitedSitemaps.has(sitemapUrl) || discovered.size >= maxPages) {
      return;
    }
    visitedSitemaps.add(sitemapUrl);

    let xml: string;
    try {
      const response = await fetch(sitemapUrl, {
        headers,
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) return;
      xml = await response.text();
    } catch {
      return;
    }

    const { urls, childSitemaps } = parseSitemapXml(xml);

    for (const rawUrl of urls) {
      if (discovered.size >= maxPages) break;
      const normalized = normalizeUrl(rawUrl, baseUrl, { stripQuery, stripHash });
      if (!normalized) continue;
      if (!isSameOrigin(normalized, baseUrl)) continue;
      if (isLikelyAssetUrl(normalized)) continue;
      if (!matchesUrlFilters(normalized, include, exclude)) continue;
      discovered.add(normalized);
    }

    for (const childUrl of childSitemaps) {
      if (discovered.size >= maxPages) break;
      const normalizedChild = normalizeUrl(childUrl, baseUrl, {
        stripQuery: false,
        stripHash: true,
      });
      if (normalizedChild && isSameOrigin(normalizedChild, baseUrl)) {
        await processSitemap(normalizedChild, depth + 1);
      }
    }
  }

  for (const sitemapUrl of seedSitemaps) {
    if (discovered.size >= maxPages) break;
    await processSitemap(sitemapUrl, 0);
  }
  return Array.from(discovered);
}

/**
 * Crawl same-origin links starting from `baseUrl` using an active Playwright BrowserContext.
 */
export async function crawlPages(
  context: BrowserContext,
  options: DiscoverOptions & {
    seedUrls?: string[];
    onProgress?: (event: ProgressEvent) => void;
  },
): Promise<string[]> {
  const {
    baseUrl,
    maxPages = 100,
    maxDepth = 3,
    include,
    exclude,
    stripQuery = false,
    stripHash = true,
    timeout = 30000,
    seedUrls = [],
    onProgress,
  } = options;

  const startUrl = normalizeUrl(baseUrl, undefined, { stripQuery, stripHash });
  if (!startUrl) {
    throw new Error(`Invalid baseUrl: ${baseUrl}`);
  }

  const visited = new Set<string>();
  const discovered = new Set<string>();
  const queue: Array<{ url: string; depth: number }> = [];

  const enqueue = (rawUrl: string, depth: number): void => {
    if (discovered.size >= maxPages) return;
    const normalized = normalizeUrl(rawUrl, startUrl, { stripQuery, stripHash });
    if (!normalized) return;
    if (!isSameOrigin(normalized, startUrl)) return;
    if (isLikelyAssetUrl(normalized)) return;
    if (!matchesUrlFilters(normalized, include, exclude)) return;
    if (discovered.has(normalized)) return;

    discovered.add(normalized);
    queue.push({ url: normalized, depth });
  };

  enqueue(startUrl, 0);
  for (const seed of seedUrls) {
    enqueue(seed, 0);
  }

  const page = await context.newPage();
  page.setDefaultTimeout(timeout);

  // Skip downloading heavy media/fonts/images while crawling links.
  await page.route('**/*', (route) => {
    const resourceType = route.request().resourceType();
    if (resourceType === 'image' || resourceType === 'media' || resourceType === 'font') {
      return route.abort();
    }
    return route.continue();
  });

  try {
    while (queue.length > 0 && visited.size < maxPages) {
      const next = queue.shift()!;
      if (visited.has(next.url)) continue;
      visited.add(next.url);

      try {
        const response = await page.goto(next.url, { waitUntil: 'domcontentloaded', timeout });

        if (!isSameOrigin(page.url(), startUrl)) {
          discovered.delete(next.url);
          continue;
        }

        const contentType = response?.headers()['content-type']?.toLowerCase() ?? '';
        if (
          contentType &&
          !contentType.includes('text/html') &&
          !contentType.includes('application/xhtml+xml')
        ) {
          if (next.url !== startUrl) {
            discovered.delete(next.url);
          }
          continue;
        }

        onProgress?.({
          phase: 'discover',
          completed: visited.size,
          total: discovered.size,
          url: next.url,
          status: 'ok',
        });

        if (next.depth < maxDepth && discovered.size < maxPages) {
          const hrefs = await page.evaluate(() => {
            const anchors = Array.from(document.querySelectorAll('a[href]'));
            return anchors
              .map((a) => (a as HTMLAnchorElement).getAttribute('href'))
              .filter((href): href is string => Boolean(href));
          });

          for (const href of hrefs) {
            if (discovered.size >= maxPages) break;
            const resolved = normalizeUrl(href, page.url(), { stripQuery, stripHash });
            if (resolved) {
              enqueue(resolved, next.depth + 1);
            }
          }
        }
      } catch (err) {
        onProgress?.({
          phase: 'discover',
          completed: visited.size,
          total: discovered.size,
          url: next.url,
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  } finally {
    await page.close();
  }

  return Array.from(discovered);
}

/**
 * Discover pages on a web app via `sitemap.xml` and/or in-browser link crawling.
 */
export async function discoverPages(
  options: DiscoverOptions & {
    auth?: AuthConfig;
    headless?: boolean;
    context?: BrowserContext;
    onProgress?: (event: ProgressEvent) => void;
  },
): Promise<string[]> {
  const {
    baseUrl,
    crawl = true,
    sitemap = true,
    robotsTxt = true,
    maxPages = 100,
    maxDepth = 3,
    include,
    exclude,
    stripQuery = false,
    stripHash = true,
    timeout = 30000,
    auth,
    headless = true,
    ignoreHTTPSErrors = false,
    context: existingContext,
    onProgress,
  } = options as DiscoverOptions & {
    auth?: AuthConfig;
    headless?: boolean;
    ignoreHTTPSErrors?: boolean;
    context?: BrowserContext;
    onProgress?: (event: ProgressEvent) => void;
  };

  const sitemapUrls = sitemap
    ? await fetchSitemapUrls(baseUrl, {
        maxPages,
        include,
        exclude,
        stripQuery,
        stripHash,
        robotsTxt,
        timeout,
        headers: auth?.headers,
      })
    : [];

  if (!crawl) {
    const startUrl = normalizeUrl(baseUrl, undefined, { stripQuery, stripHash });
    const combined = new Set<string>(sitemapUrls);
    if (startUrl && matchesUrlFilters(startUrl, include, exclude)) {
      combined.add(startUrl);
    }
    return Array.from(combined).slice(0, maxPages);
  }

  if (existingContext) {
    return crawlPages(existingContext, {
      baseUrl,
      maxPages,
      maxDepth,
      include,
      exclude,
      stripQuery,
      stripHash,
      timeout,
      seedUrls: sitemapUrls,
      onProgress,
    });
  }

  const browser = await chromium.launch({ headless });
  try {
    const context = await createBrowserContext(browser, auth, { ignoreHTTPSErrors });

    return await crawlPages(context, {
      baseUrl,
      maxPages,
      maxDepth,
      include,
      exclude,
      stripQuery,
      stripHash,
      timeout,
      seedUrls: sitemapUrls,
      onProgress,
    });
  } finally {
    await browser.close();
  }
}
