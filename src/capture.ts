import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { createBrowserContext } from './browser.js';
import { discoverPages } from './discover.js';
import type {
  CaptureFailure,
  CaptureInput,
  CaptureResult,
  DiscoverOptions,
  PageTarget,
  ProgressEvent,
  ScreencapOptions,
  ScreenshotArtifact,
} from './types.js';
import { buildScreenshotFilename, normalizeUrl, resolveViewports } from './url.js';

interface ResolvedTarget extends PageTarget {
  url: string;
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

function resolveTargetFilename(name: string): string {
  const base = path.basename(name.trim());
  const stem = base.split('.')[0];
  if (
    !base ||
    base === '.' ||
    base === '..' ||
    base.toLowerCase() === 'manifest.json' ||
    WINDOWS_RESERVED.test(stem)
  ) {
    throw new Error(`Invalid target filename: ${name}`);
  }
  return base;
}

async function applyHideSelectors(page: Page, selectors: string[]): Promise<void> {
  if (selectors.length === 0) return;
  await page.evaluate((sels) => {
    for (const sel of sels) {
      document.querySelectorAll(sel).forEach((el) => {
        (el as HTMLElement).style.setProperty('visibility', 'hidden', 'important');
      });
    }
  }, selectors);
}

function toPageTarget(input: CaptureInput, baseUrl?: string): ResolvedTarget {
  const rawObj: PageTarget = typeof input === 'string' ? { url: input } : input;
  const normalized = normalizeUrl(rawObj.url, baseUrl, {
    stripQuery: false,
    stripHash: false,
  });
  if (!normalized) {
    throw new Error(`Invalid page URL: ${rawObj.url}`);
  }
  return {
    ...rawObj,
    url: normalized,
    ...(rawObj.filename ? { filename: resolveTargetFilename(rawObj.filename) } : {}),
  };
}

function uniquePath(outDir: string, filename: string, usedFilenames: Set<string>): string {
  if (!usedFilenames.has(filename)) {
    usedFilenames.add(filename);
    return path.join(outDir, filename);
  }
  const ext = path.extname(filename);
  const stem = filename.slice(0, -ext.length);
  let counter = 2;
  while (usedFilenames.has(`${stem}_${counter}${ext}`)) {
    counter += 1;
  }
  const unique = `${stem}_${counter}${ext}`;
  usedFilenames.add(unique);
  return path.join(outDir, unique);
}

/**
 * Discover and/or capture screenshots for all target pages across configured viewports.
 */
export async function screencap(options: ScreencapOptions): Promise<CaptureResult> {
  const startedAt = Date.now();
  const {
    baseUrl,
    pages = [],
    discover,
    outDir = './screenshots',
    viewports: rawViewports,
    fullPage: defaultFullPage = true,
    selector: defaultSelector,
    format = 'png',
    quality,
    concurrency = 4,
    timeout = 30000,
    waitUntil = 'networkidle',
    waitForSelector: defaultWaitForSelector,
    waitForTimeout: defaultWaitForTimeout,
    colorScheme,
    animations = 'disabled',
    mask = [],
    hideSelectors = [],
    retries = 0,
    ignoreHTTPSErrors = false,
    auth,
    headless = true,
    writeManifest = true,
    onProgress,
    initScript: initScriptOption,
    frozenTime,
    stableFrames = false,
    failOnPageError = false,
    ignorePageErrors = [],
    isolateContext: defaultIsolateContext = false,
    failOnHttpError = false,
  } = options;

  const shouldDiscover =
    discover === true ||
    (typeof discover === 'object' && discover !== null) ||
    (discover === undefined && Boolean(baseUrl) && pages.length === 0);

  if (!shouldDiscover && pages.length === 0) {
    throw new Error('Provide either `pages` or `baseUrl` (with discovery enabled).');
  }

  const discoverConfig: DiscoverOptions | null = shouldDiscover
    ? {
        ...(typeof discover === 'object' ? discover : {}),
        baseUrl: (typeof discover === 'object' && discover.baseUrl) || baseUrl || '',
      }
    : null;

  if (discoverConfig && !discoverConfig.baseUrl) {
    throw new Error('`baseUrl` is required when `discover` is enabled.');
  }
  if (frozenTime !== undefined && Number.isNaN(new Date(frozenTime).getTime())) {
    throw new Error(`Invalid frozenTime: ${String(frozenTime)}`);
  }

  const viewports = resolveViewports(rawViewports);
  const resolvedOutDir = path.resolve(outDir);
  await mkdir(resolvedOutDir, { recursive: true });

  const browser = await chromium.launch({ headless });
  const screenshots: ScreenshotArtifact[] = [];
  const failures: CaptureFailure[] = [];
  let discoveredUrls: string[] = [];
  const emitProgress = (event: ProgressEvent): void => {
    try {
      onProgress?.(event);
    } catch {
      // Progress callbacks must not abort capture.
    }
  };
  const authOriginSet = new Set<string>();
  const addAuthOrigin = (value: string): void => {
    try {
      authOriginSet.add(new URL(value).origin);
    } catch {
      // Ignore malformed URLs; validation happens later.
    }
  };

  try {
    if (discoverConfig) {
      addAuthOrigin(discoverConfig.baseUrl);
      const discoveryContext = await createBrowserContext(browser, auth, {
        colorScheme,
        ignoreHTTPSErrors,
        authOrigins: [discoverConfig.baseUrl],
      });
      try {
        discoveredUrls = await discoverPages({
          ...discoverConfig,
          timeout: discoverConfig.timeout ?? timeout,
          auth,
          context: discoveryContext,
          onProgress,
        });
      } finally {
        await discoveryContext.close();
      }
    }

    // Merge explicit pages and discovered URLs, keeping explicit PageTarget metadata on duplicates.
    const targetMap = new Map<string, ResolvedTarget>();
    for (const input of pages) {
      const target = toPageTarget(input, baseUrl);
      targetMap.set(target.url, target);
    }
    for (const url of discoveredUrls) {
      if (!targetMap.has(url)) {
        targetMap.set(url, { url });
      }
    }

    const targets = Array.from(targetMap.values());
    if (baseUrl) addAuthOrigin(baseUrl);
    for (const target of targets) addAuthOrigin(target.url);
    const authOrigins = Array.from(authOriginSet);
    const totalTasks = targets.length * viewports.length;
    let completedTasks = 0;
    const usedFilenames = new Set<string>();

    for (const vp of viewports) {
      const plannedPaths = targets.map((target) => {
        const filename = target.filename
          ? target.filename
          : buildScreenshotFilename(target.url, vp.name, format, target.name);
        return uniquePath(resolvedOutDir, filename, usedFilenames);
      });

      const context = await createBrowserContext(browser, auth, {
        viewport: vp,
        colorScheme,
        ignoreHTTPSErrors,
        authOrigins,
      });
      try {
        let nextIndex = 0;
        const workerCount = Math.max(1, Math.min(concurrency, targets.length));

        const runWorker = async (): Promise<void> => {
          while (true) {
            const idx = nextIndex;
            nextIndex += 1;
            if (idx >= targets.length) break;

            const target = targets[idx];
            const filePath = plannedPaths[idx];
            const taskStart = Date.now();
            const targetSelector = target.selector ?? defaultSelector;
            const targetFullPage = targetSelector ? false : (target.fullPage ?? defaultFullPage);
            const targetWaitSelector = target.waitForSelector ?? defaultWaitForSelector;
            const targetWaitTimeout = target.waitForTimeout ?? defaultWaitForTimeout;

            let lastError: unknown;
            let captured: ScreenshotArtifact | null = null;

            for (let attempt = 0; attempt <= retries; attempt += 1) {
              const isolate = target.isolateContext ?? defaultIsolateContext;
              let activeContext: BrowserContext | null = null;
              let page: Page | null = null;

              try {
                activeContext = isolate
                  ? await createBrowserContext(browser, auth, {
                      viewport: vp,
                      colorScheme,
                      ignoreHTTPSErrors,
                      authOrigins,
                    })
                  : context;
                page = await activeContext.newPage();
                page.setDefaultTimeout(timeout);
                const pageErrors: string[] = [];
                page.on('pageerror', (err) => pageErrors.push(err.message));
                if (frozenTime !== undefined) {
                  // Playwright's clock controller needs a document first;
                  // navigate, then install. Some embedding environments
                  // (vitest workers) make install throw instead, in which
                  // case fall back to freezing Date via an init script
                  // (timers keep running, Date reads stay frozen).
                  let clockInstalled = false;
                  try {
                    await page.goto('about:blank');
                    await page.clock.install({ time: new Date(frozenTime) });
                    clockInstalled = true;
                  } catch {
                    clockInstalled = false;
                  }
                  if (!clockInstalled) {
                    const frozenMs = new Date(frozenTime).getTime();
                    await page.addInitScript(
                      `(() => { const RealDate = window.Date; const frozen = ${frozenMs}; class FrozenDate extends RealDate { constructor(...args) { super(...(args.length ? args : [frozen])); } static now() { return frozen; } } window.Date = FrozenDate; })();`,
                    );
                  }
                }
                const seedScript =
                  target.initScript ??
                  (typeof initScriptOption === 'function'
                    ? initScriptOption(target)
                    : initScriptOption);
                if (seedScript) await page.addInitScript(seedScript);

                const response = await page.goto(target.url, { waitUntil, timeout });
                if (failOnHttpError && response && response.status() >= 400) {
                  throw new Error(`HTTP ${response.status()} for ${target.url}`);
                }

                if (targetWaitSelector) {
                  await page.locator(targetWaitSelector).first().waitFor({
                    state: 'visible',
                    timeout,
                  });
                }

                if (target.markerText) {
                  await page
                    .getByText(target.markerText, { exact: false })
                    .filter({ visible: true })
                    .first()
                    .waitFor({ state: 'visible', timeout });
                }

                if (hideSelectors.length > 0) {
                  await applyHideSelectors(page, hideSelectors);
                }

                if (targetWaitTimeout && targetWaitTimeout > 0) {
                  await page.waitForTimeout(targetWaitTimeout);
                }

                const fatalPageErrors = pageErrors.filter(
                  (m) => !ignorePageErrors.some((ignored) => m.includes(ignored)),
                );
                if (failOnPageError && fatalPageErrors.length > 0) {
                  throw new Error(`Uncaught page error(s): ${fatalPageErrors.join('; ')}`);
                }

                const maskLocators = mask.map((sel) => page!.locator(sel));

                const screenshotOptions = {
                  path: filePath,
                  type: format,
                  animations,
                  ...(maskLocators.length > 0 ? { mask: maskLocators } : {}),
                  ...(format === 'jpeg' && quality !== undefined ? { quality } : {}),
                };

                let capturedWidth = vp.width;
                let capturedHeight = vp.height;
                if (targetSelector) {
                  const locator = page.locator(targetSelector).first();
                  const box = await locator.boundingBox();
                  if (box) {
                    capturedWidth = Math.round(box.width);
                    capturedHeight = Math.round(box.height);
                  }
                  if (stableFrames) {
                    let buffer: Buffer | null = null;
                    let previousHash = '';
                    for (let shot = 0; shot < 25; shot += 1) {
                      buffer = await locator.screenshot({
                        animations,
                        ...(maskLocators.length > 0 ? { mask: maskLocators } : {}),
                      });
                      const hash = createHash('sha1').update(buffer).digest('hex');
                      if (hash === previousHash) break;
                      previousHash = hash;
                      await page.waitForTimeout(400);
                    }
                    if (!buffer) throw new Error('Stable-frame capture produced no frame');
                    await writeFile(filePath, buffer);
                  } else {
                    await locator.screenshot(screenshotOptions);
                  }
                } else if (stableFrames) {
                  const { path: _path, ...bufferOptions } = screenshotOptions;
                  let buffer: Buffer | null = null;
                  let previousHash = '';
                  for (let shot = 0; shot < 25; shot += 1) {
                    buffer = await page.screenshot({
                      ...bufferOptions,
                      fullPage: targetFullPage,
                    });
                    const hash = createHash('sha1').update(buffer).digest('hex');
                    if (hash === previousHash) break;
                    previousHash = hash;
                    await page.waitForTimeout(400);
                  }
                  if (!buffer) throw new Error('Stable-frame capture produced no frame');
                  await writeFile(filePath, buffer);
                } else {
                  await page.screenshot({
                    ...screenshotOptions,
                    fullPage: targetFullPage,
                  });
                }

                captured = {
                  url: target.url,
                  path: filePath,
                  viewport: vp.name,
                  width: capturedWidth,
                  height: capturedHeight,
                  fullPage: targetFullPage,
                  ...(targetSelector ? { selector: targetSelector } : {}),
                  durationMs: Date.now() - taskStart,
                  ...(response ? { httpStatus: response.status() } : {}),
                };
                break;
              } catch (err) {
                lastError = err;
              } finally {
                if (page) {
                  try {
                    await page.close();
                  } catch {
                    // Ignore close failures; the original error is more useful.
                  }
                }
                if (activeContext && activeContext !== context) {
                  try {
                    await activeContext.close();
                  } catch {
                    // Ignore close failures.
                  }
                }
              }
            }

            if (captured) {
              screenshots.push(captured);
              completedTasks += 1;
              emitProgress({
                phase: 'capture',
                completed: completedTasks,
                total: totalTasks,
                url: target.url,
                viewport: vp.name,
                status: 'ok',
              });
            } else {
              const message = lastError instanceof Error ? lastError.message : String(lastError);
              failures.push({
                url: target.url,
                viewport: vp.name,
                error: message,
              });
              completedTasks += 1;
              emitProgress({
                phase: 'capture',
                completed: completedTasks,
                total: totalTasks,
                url: target.url,
                viewport: vp.name,
                status: 'error',
                error: message,
              });
            }
          }
        };

        await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  screenshots.sort(
    (a, b) =>
      a.viewport.localeCompare(b.viewport) ||
      a.url.localeCompare(b.url) ||
      a.path.localeCompare(b.path),
  );
  failures.sort(
    (a, b) =>
      (a.viewport ?? '').localeCompare(b.viewport ?? '') || a.url.localeCompare(b.url),
  );

  const totalDurationMs = Date.now() - startedAt;
  let manifestPath: string | undefined;

  if (writeManifest) {
    manifestPath = path.join(resolvedOutDir, 'manifest.json');
    const manifest = {
      generatedAt: new Date().toISOString(),
      totalDurationMs,
      discoveredUrls,
      screenshots,
      failures,
    };
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  return {
    screenshots,
    failures,
    discoveredUrls,
    totalDurationMs,
    manifestPath,
  };
}
