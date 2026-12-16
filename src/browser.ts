import type { Browser, BrowserContext, BrowserContextOptions } from 'playwright';
import type { AuthConfig, ViewportConfig } from './types.js';

export interface ContextBuildOptions {
  viewport?: ViewportConfig;
  colorScheme?: 'light' | 'dark' | 'no-preference';
  ignoreHTTPSErrors?: boolean;
  /**
   * Origins (scheme://host[:port]) that may receive `auth.headers`.
   * When provided, auth headers are only attached to matching requests;
   * when omitted, headers are attached to every request in the context.
   */
  authOrigins?: string[];
}

/**
 * Create a Playwright BrowserContext configured with authentication, viewport, and rendering options.
 */
export async function createBrowserContext(
  browser: Browser,
  auth?: AuthConfig,
  options: ContextBuildOptions = {},
): Promise<BrowserContext> {
  const { viewport, colorScheme, ignoreHTTPSErrors, authOrigins } = options;
  const hasHeaders = auth?.headers && Object.keys(auth.headers).length > 0;
  const scopedHeaders = hasHeaders && authOrigins !== undefined;

  const contextOptions: BrowserContextOptions = {
    viewport: viewport ? { width: viewport.width, height: viewport.height } : undefined,
    deviceScaleFactor: viewport?.deviceScaleFactor,
    isMobile: viewport?.isMobile,
    hasTouch: viewport?.hasTouch,
    colorScheme,
    ignoreHTTPSErrors,
    storageState: auth?.storageState,
    extraHTTPHeaders: scopedHeaders ? undefined : auth?.headers,
    httpCredentials: auth?.httpCredentials,
  };

  const context = await browser.newContext(contextOptions);

  if (scopedHeaders && auth?.headers) {
    const allowed = new Set<string>();
    for (const origin of authOrigins ?? []) {
      try {
        allowed.add(new URL(origin).origin);
      } catch {
        // Ignore malformed origins.
      }
    }
    const headers = auth.headers;
    await context.route('**/*', (route) => {
      let origin: string;
      try {
        origin = new URL(route.request().url()).origin;
      } catch {
        return route.fallback();
      }
      if (!allowed.has(origin)) {
        return route.fallback();
      }
      return route.continue({
        headers: { ...route.request().headers(), ...headers },
      });
    });
  }

  if (auth?.cookies && auth.cookies.length > 0) {
    await context.addCookies(auth.cookies);
  }

  return context;
}
