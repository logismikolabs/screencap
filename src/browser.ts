import type { Browser, BrowserContext, BrowserContextOptions } from 'playwright';
import type { AuthConfig, ViewportConfig } from './types.js';

export interface ContextBuildOptions {
  viewport?: ViewportConfig;
  colorScheme?: 'light' | 'dark' | 'no-preference';
  ignoreHTTPSErrors?: boolean;
}

/**
 * Create a Playwright BrowserContext configured with authentication, viewport, and rendering options.
 */
export async function createBrowserContext(
  browser: Browser,
  auth?: AuthConfig,
  options: ContextBuildOptions = {},
): Promise<BrowserContext> {
  const { viewport, colorScheme, ignoreHTTPSErrors } = options;

  const contextOptions: BrowserContextOptions = {
    viewport: viewport ? { width: viewport.width, height: viewport.height } : undefined,
    deviceScaleFactor: viewport?.deviceScaleFactor,
    isMobile: viewport?.isMobile,
    hasTouch: viewport?.hasTouch,
    colorScheme,
    ignoreHTTPSErrors,
    storageState: auth?.storageState,
    extraHTTPHeaders: auth?.headers,
    httpCredentials: auth?.httpCredentials,
  };

  const context = await browser.newContext(contextOptions);

  if (auth?.cookies && auth.cookies.length > 0) {
    await context.addCookies(auth.cookies);
  }

  return context;
}
