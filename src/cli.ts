#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { screencap } from './capture.js';
import { VIEWPORT_PRESETS, type ScreencapOptions, type ViewportConfig, type WaitUntilEvent } from './types.js';

const HELP_TEXT = `
screencap - Capture screenshots across all pages of a web app

Usage:
  screencap --url <baseUrl> [options]
  screencap --pages <url1,url2,...> [options]

Options:
  -u, --url <url>               Base URL of the web app
  -p, --pages <urls>            Comma-separated list of URLs or relative paths (repeatable)
      --pages-file <path>       File containing one URL/path per line (supports # comments)
  -o, --out <dir>               Output directory (default: "./screenshots")
      --discover                Enable auto-discovery (default: true when --url is set without --pages)
      --no-crawl                Disable in-browser link crawling during discovery
      --no-sitemap              Disable sitemap.xml lookup during discovery
      --max-pages <n>           Maximum pages to discover (default: 100)
      --max-depth <n>           Maximum link crawl depth (default: 3)
      --include <pattern>       Include URL glob pattern (repeatable)
      --exclude <pattern>       Exclude URL glob pattern (repeatable)
  -v, --viewports <list>        Comma-separated presets (desktop,tablet,mobile) or WxH (e.g. 1280x720)
      --full-page               Capture full scrollable page (default: true)
      --no-full-page            Capture viewport only
  -s, --selector <css>          Capture a specific CSS selector instead of the full page
  -f, --format <png|jpeg>       Screenshot image format (default: "png")
      --quality <0-100>         JPEG quality (only when --format jpeg)
  -c, --concurrency <n>         Concurrent pages per viewport (default: 4)
      --timeout <ms>            Navigation/screenshot timeout in ms (default: 30000)
      --wait-until <event>      load | domcontentloaded | networkidle | commit (default: "networkidle")
      --wait-for-selector <css> Wait for selector to be visible before capture
      --wait-for-timeout <ms>   Extra wait in ms after page load
      --color-scheme <mode>     light | dark | no-preference
      --animations <mode>       disabled | allow (default: "disabled")
      --mask <selector>         CSS selector to mask during capture (repeatable)
      --hide <selector>         CSS selector to hide before capture (repeatable)
      --retries <n>             Retry attempts for failed captures (default: 0)
      --ignore-https-errors     Ignore HTTPS certificate errors
      --storage-state <path>    Path to Playwright storageState JSON file for auth
      --seed-file <path>        Browser script file run before navigation (seeds state)
      --frozen-time <iso>       Freeze the page clock at this ISO instant
      --stable-frames           Shoot until two consecutive frames are identical
      --fail-on-page-error      Fail captures whose page raises an uncaught error
      --fail-on-http-error      Fail captures whose page responds with an HTTP error status
      --header <Key:Value>      Extra HTTP header (repeatable)
      --headed                  Run browser in headed mode
  -h, --help                    Show this help message
      --version                 Show version
`.trim();

function parseViewportToken(token: string): ViewportConfig | keyof typeof VIEWPORT_PRESETS {
  const trimmed = token.trim().toLowerCase();
  if (trimmed === 'desktop' || trimmed === 'tablet' || trimmed === 'mobile') {
    return trimmed;
  }
  const match = trimmed.match(/^(\d+)x(\d+)$/);
  if (!match) {
    throw new Error(
      `Invalid viewport "${token}". Expected desktop, tablet, mobile, or WxH (e.g. 1280x720).`,
    );
  }
  const width = Number.parseInt(match[1], 10);
  const height = Number.parseInt(match[2], 10);
  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid viewport "${token}". Width and height must be positive.`);
  }
  return {
    name: `${width}x${height}`,
    width,
    height,
  };
}

function parseNonNegativeInt(value: string, flag: string): number {
  if (!/^\d+$/.test(value)) {
    throw new Error(`${flag} must be a non-negative integer (got "${value}").`);
  }
  return Number.parseInt(value, 10);
}

function parsePositiveInt(value: string, flag: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive integer (got "${value}").`);
  }
  return parsed;
}

export async function parseCliArgs(argv: string[]): Promise<{
  help: boolean;
  version: boolean;
  options: ScreencapOptions;
}> {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: false,
    options: {
      url: { type: 'string', short: 'u' },
      pages: { type: 'string', short: 'p', multiple: true },
      'pages-file': { type: 'string' },
      out: { type: 'string', short: 'o' },
      discover: { type: 'boolean' },
      'no-crawl': { type: 'boolean' },
      'no-sitemap': { type: 'boolean' },
      'max-pages': { type: 'string' },
      'max-depth': { type: 'string' },
      include: { type: 'string', multiple: true },
      exclude: { type: 'string', multiple: true },
      viewports: { type: 'string', short: 'v' },
      'full-page': { type: 'boolean' },
      'no-full-page': { type: 'boolean' },
      selector: { type: 'string', short: 's' },
      format: { type: 'string', short: 'f' },
      quality: { type: 'string' },
      concurrency: { type: 'string', short: 'c' },
      timeout: { type: 'string' },
      'wait-until': { type: 'string' },
      'wait-for-selector': { type: 'string' },
      'wait-for-timeout': { type: 'string' },
      'color-scheme': { type: 'string' },
      animations: { type: 'string' },
      mask: { type: 'string', multiple: true },
      hide: { type: 'string', multiple: true },
      retries: { type: 'string' },
      'ignore-https-errors': { type: 'boolean' },
      'storage-state': { type: 'string' },
      'seed-file': { type: 'string' },
      'frozen-time': { type: 'string' },
      'stable-frames': { type: 'boolean' },
      'fail-on-page-error': { type: 'boolean' },
      'fail-on-http-error': { type: 'boolean' },
      header: { type: 'string', multiple: true },
      headed: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean' },
    },
  });

  if (values.help) {
    return { help: true, version: false, options: {} };
  }
  if (values.version) {
    return { help: false, version: true, options: {} };
  }

  const pages: string[] = [];
  if (values.pages) {
    for (const chunk of values.pages) {
      for (const item of chunk.split(',')) {
        const trimmed = item.trim();
        if (trimmed) pages.push(trimmed);
      }
    }
  }

  if (values['pages-file']) {
    const raw = await readFile(path.resolve(values['pages-file']), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.replace(/\s+#.*$/, '').trim();
      if (trimmed && !trimmed.startsWith('#')) {
        pages.push(trimmed);
      }
    }
  }

  const headers: Record<string, string> = {};
  if (values.header) {
    for (const entry of values.header) {
      const colonIdx = entry.indexOf(':');
      if (colonIdx <= 0) {
        throw new Error(`Invalid --header "${entry}". Expected "Key:Value".`);
      }
      const key = entry.slice(0, colonIdx).trim();
      const val = entry.slice(colonIdx + 1).trim();
      headers[key] = val;
    }
  }

  const viewports = values.viewports
    ? values.viewports.split(',').filter(Boolean).map(parseViewportToken)
    : undefined;

  const format = values.format;
  if (format !== undefined && format !== 'png' && format !== 'jpeg') {
    throw new Error(`Invalid --format "${format}". Expected "png" or "jpeg".`);
  }

  const waitUntil = values['wait-until'] as WaitUntilEvent | undefined;
  if (
    waitUntil !== undefined &&
    !['load', 'domcontentloaded', 'networkidle', 'commit'].includes(waitUntil)
  ) {
    throw new Error(
      `Invalid --wait-until "${waitUntil}". Expected load, domcontentloaded, networkidle, or commit.`,
    );
  }

  const colorScheme = values['color-scheme'];
  if (
    colorScheme !== undefined &&
    colorScheme !== 'light' &&
    colorScheme !== 'dark' &&
    colorScheme !== 'no-preference'
  ) {
    throw new Error(
      `Invalid --color-scheme "${colorScheme}". Expected light, dark, or no-preference.`,
    );
  }

  const animations = values.animations;
  if (animations !== undefined && animations !== 'disabled' && animations !== 'allow') {
    throw new Error(`Invalid --animations "${animations}". Expected disabled or allow.`);
  }

  const retriesRaw = values.retries;
  let retries: number | undefined;
  if (retriesRaw !== undefined) {
    const parsed = Number.parseInt(retriesRaw, 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error(`--retries must be a non-negative integer (got "${retriesRaw}").`);
    }
    retries = parsed;
  }

  const hasDiscoverFlags =
    values.discover === true ||
    values['no-crawl'] === true ||
    values['no-sitemap'] === true ||
    values['max-pages'] !== undefined ||
    values['max-depth'] !== undefined ||
    (values.include?.length ?? 0) > 0 ||
    (values.exclude?.length ?? 0) > 0;

  const discoverOption = hasDiscoverFlags
    ? {
        crawl: values['no-crawl'] ? false : true,
        sitemap: values['no-sitemap'] ? false : true,
        ...(values['max-pages'] ? { maxPages: parsePositiveInt(values['max-pages'], '--max-pages') } : {}),
        ...(values['max-depth'] ? { maxDepth: parsePositiveInt(values['max-depth'], '--max-depth') } : {}),
        ...(values.include ? { include: values.include } : {}),
        ...(values.exclude ? { exclude: values.exclude } : {}),
      }
    : values.discover;

  const fullPage = values['no-full-page']
    ? false
    : values['full-page'] !== undefined
      ? values['full-page']
      : undefined;

  const seedScript = values['seed-file']
    ? await readFile(path.resolve(values['seed-file']), 'utf8')
    : undefined;

  const options: ScreencapOptions = {
    baseUrl: values.url,
    pages,
    discover: discoverOption,
    outDir: values.out ?? './screenshots',
    viewports,
    fullPage,
    selector: values.selector,
    format,
    quality: values.quality !== undefined ? parseNonNegativeInt(values.quality, '--quality') : undefined,
    concurrency: values.concurrency
      ? parsePositiveInt(values.concurrency, '--concurrency')
      : undefined,
    timeout: values.timeout ? parsePositiveInt(values.timeout, '--timeout') : undefined,
    waitUntil,
    waitForSelector: values['wait-for-selector'],
    waitForTimeout: values['wait-for-timeout']
      ? parseNonNegativeInt(values['wait-for-timeout'], '--wait-for-timeout')
      : undefined,
    colorScheme,
    animations,
    mask: values.mask,
    hideSelectors: values.hide,
    retries,
    ignoreHTTPSErrors: values['ignore-https-errors'],
    headless: values.headed ? false : true,
    initScript: seedScript,
    frozenTime: values['frozen-time'],
    stableFrames: values['stable-frames'] ? true : undefined,
    failOnPageError: values['fail-on-page-error'] ? true : undefined,
    failOnHttpError: values['fail-on-http-error'] ? true : undefined,
    auth:
      values['storage-state'] || Object.keys(headers).length > 0
        ? {
            storageState: values['storage-state'],
            headers: Object.keys(headers).length > 0 ? headers : undefined,
          }
        : undefined,
  };

  return { help: false, version: false, options };
}

async function main(): Promise<void> {
  const { help, version, options } = await parseCliArgs(process.argv.slice(2));

  if (help) {
    console.log(HELP_TEXT);
    return;
  }

  if (version) {
    const pkgPath = new URL('../package.json', import.meta.url);
    const pkg = JSON.parse(await readFile(pkgPath, 'utf8')) as { version: string };
    console.log(pkg.version);
    return;
  }

  const result = await screencap({
    ...options,
    onProgress: (ev) => {
      if (ev.phase === 'discover') {
        const tag = ev.status === 'ok' ? 'DISCOVER' : 'DISCOVER ERR';
        console.log(`[${tag}] (${ev.completed}/${ev.total}) ${ev.url}`);
      } else {
        const tag = ev.status === 'ok' ? 'CAPTURED' : 'FAILED';
        console.log(
          `[${tag}] (${ev.completed}/${ev.total}) [${ev.viewport}] ${ev.url}${
            ev.error ? ` -> ${ev.error}` : ''
          }`,
        );
      }
    },
  });

  console.log('');
  console.log(
    `Done in ${(result.totalDurationMs / 1000).toFixed(2)}s: ${result.screenshots.length} captured, ${result.failures.length} failed.`,
  );
  if (result.manifestPath) {
    console.log(`Manifest: ${result.manifestPath}`);
  }

  if (result.failures.length > 0) {
    process.exitCode = 1;
  }
}

const isMainModule =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(realpathSync(path.resolve(process.argv[1]))).href;

if (isMainModule) {
  main().catch((err) => {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
