import type { BrowserContextOptions } from 'playwright';

/**
 * Viewport configuration for screenshot capture.
 */
export interface ViewportConfig {
  /** Human-readable name used in output filenames (e.g. "desktop", "mobile"). */
  name: string;
  /** Viewport width in CSS pixels. */
  width: number;
  /** Viewport height in CSS pixels. */
  height: number;
  /** Device scale factor (defaults to 1). */
  deviceScaleFactor?: number;
  /** Whether the meta viewport tag is taken into account (defaults to false). */
  isMobile?: boolean;
  /** Whether the viewport supports touch events (defaults to false). */
  hasTouch?: boolean;
}

/**
 * Built-in viewport presets.
 */
export const VIEWPORT_PRESETS: Record<'desktop' | 'tablet' | 'mobile', ViewportConfig> = {
  desktop: {
    name: 'desktop',
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  },
  tablet: {
    name: 'tablet',
    width: 768,
    height: 1024,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  mobile: {
    name: 'mobile',
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  },
};

/**
 * A cookie to inject into the browser context before capturing.
 */
export interface CookieConfig {
  name: string;
  value: string;
  url?: string;
  domain?: string;
  path?: string;
  expires?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
}

/**
 * Authentication and request context options.
 */
export interface AuthConfig {
  /** Path to a Playwright storageState JSON file, or an in-memory storageState object. */
  storageState?: BrowserContextOptions['storageState'];
  /** Extra HTTP headers sent with every request (e.g., Authorization). */
  headers?: Record<string, string>;
  /** Cookies to add to the browser context. */
  cookies?: CookieConfig[];
  /** HTTP Basic/Digest authentication credentials. */
  httpCredentials?: {
    username: string;
    password: string;
  };
}

/**
 * Options for automatic page discovery.
 */
export interface DiscoverOptions {
  /** Base URL of the web app to discover pages from. */
  baseUrl: string;
  /** Crawl same-origin links rendered in the browser (default: true). */
  crawl?: boolean;
  /** Fetch and parse sitemap.xml (default: true). */
  sitemap?: boolean;
  /** Maximum number of pages to discover (default: 100). */
  maxPages?: number;
  /** Maximum link crawl depth from baseUrl (default: 3). */
  maxDepth?: number;
  /** Glob or RegExp patterns: only URLs matching at least one pattern are included. */
  include?: Array<string | RegExp>;
  /** Glob or RegExp patterns: matching URLs are excluded. */
  exclude?: Array<string | RegExp>;
  /** Strip query strings when normalizing/deduplicating URLs (default: false). */
  stripQuery?: boolean;
  /** Strip URL hash fragments when normalizing/deduplicating URLs (default: true). */
  stripHash?: boolean;
  /** Inspect robots.txt for Sitemap directives when sitemap discovery is enabled (default: true). */
  robotsTxt?: boolean;
  /** Custom timeout in ms for page navigation / sitemap requests (default: 30000). */
  timeout?: number;
}

/**
 * A specific page target provided by the user.
 */
export interface PageTarget {
  /** Absolute URL, or path relative to `baseUrl` if `baseUrl` is set. */
  url: string;
  /** Optional custom filename stem (without extension or viewport suffix). */
  name?: string;
  /** Override CSS selector to screenshot a specific element on this page. */
  selector?: string;
  /** Override full-page capture for this target. */
  fullPage?: boolean;
  /** Wait for this CSS selector to become visible before capturing. */
  waitForSelector?: string;
  /** Additional delay in ms after load before capturing. */
  waitForTimeout?: number;
  /** Browser script run before navigation (e.g. seed localStorage state). */
  initScript?: string;
  /** Assert this text is visibly present before capturing; the capture fails otherwise. */
  markerText?: string;
  /** Exact output filename (basename only, e.g. "study-light.png"). Overrides generated naming. */
  filename?: string;
  /**
   * Capture this target in its own fresh browser context (isolated storage),
   * instead of sharing the per-viewport context. Required when per-page
   * init-script seeds must not leak into the next capture.
   */
  isolateContext?: boolean;
}

export type CaptureInput = string | PageTarget;

export type WaitUntilEvent = 'load' | 'domcontentloaded' | 'networkidle' | 'commit';

/**
 * Progress event emitted during discovery and capture.
 */
export interface ProgressEvent {
  phase: 'discover' | 'capture';
  completed: number;
  total: number;
  url: string;
  viewport?: string;
  status: 'ok' | 'error';
  error?: string;
}

/**
 * Top-level options for `screencap()`.
 */
export interface ScreencapOptions {
  /** Base URL of the web app (used for discovery and resolving relative `pages`). */
  baseUrl?: string;
  /** Explicit list of URLs or PageTarget objects to capture. */
  pages?: CaptureInput[];
  /** Auto-discovery settings. Pass `true` for defaults (requires `baseUrl`), or an options object. */
  discover?: boolean | Partial<DiscoverOptions>;
  /** Output directory where screenshots and `manifest.json` are saved (default: "./screenshots"). */
  outDir?: string;
  /** Viewports to capture for each page (default: `[VIEWPORT_PRESETS.desktop]`). */
  viewports?: Array<ViewportConfig | keyof typeof VIEWPORT_PRESETS>;
  /** Capture the full scrollable page (default: true). Ignored when `selector` is set. */
  fullPage?: boolean;
  /** Default CSS selector to capture a specific element instead of the page. */
  selector?: string;
  /** Image format (default: "png"). */
  format?: 'png' | 'jpeg';
  /** JPEG quality 0-100 (only used when format is "jpeg"). */
  quality?: number;
  /** Number of concurrent pages captured per viewport (default: 4). */
  concurrency?: number;
  /** Navigation and screenshot timeout in ms (default: 30000). */
  timeout?: number;
  /** Playwright load state to wait for before capturing (default: "networkidle"). */
  waitUntil?: WaitUntilEvent;
  /** Default CSS selector to wait for before capturing each page. */
  waitForSelector?: string;
  /** Default extra delay in ms after page load before capturing. */
  waitForTimeout?: number;
  /** Emulate prefers-color-scheme ("light" | "dark" | "no-preference"). */
  colorScheme?: 'light' | 'dark' | 'no-preference';
  /** Control CSS animations/transitions during screenshots (default: "disabled"). */
  animations?: 'disabled' | 'allow';
  /** CSS selectors to mask with a colored box during screenshots (dynamic content). */
  mask?: string[];
  /** CSS selectors to hide (`visibility: hidden !important`) before capturing. */
  hideSelectors?: string[];
  /** Number of retry attempts for failed page captures (default: 0). */
  retries?: number;
  /** Ignore HTTPS certificate errors, useful for local dev servers (default: false). */
  ignoreHTTPSErrors?: boolean;
  /** Authentication configuration (storageState, headers, cookies, httpCredentials). */
  auth?: AuthConfig;
  /** Run browser in headless mode (default: true). */
  headless?: boolean;
  /** Write `manifest.json` in `outDir` (default: true). */
  writeManifest?: boolean;
  /** Optional progress callback. */
  onProgress?: (event: ProgressEvent) => void;
  /**
   * Browser script run before navigation on every page, or a factory
   * returning one per target (e.g. per-page seed exceptions). A target's own
   * `initScript` takes precedence over this option.
   */
  initScript?: string | ((target: PageTarget & { url: string }) => string | undefined);
  /** Frozen clock instant (ISO string or epoch ms) installed before navigation. */
  frozenTime?: string | number;
  /** Fail a capture when the page responds with an HTTP error status (default: false). */
  failOnHttpError?: boolean;
  /**
   * Capture viewport screenshots only after two consecutive frames are
   * identical (bounded retries), so late hydration does not land in the image.
   */
  stableFrames?: boolean;
  /** Fail a capture when the page raises an uncaught error (default: false). */
  failOnPageError?: boolean;
  /** Substrings of page-error messages to ignore when failOnPageError is set. */
  ignorePageErrors?: string[];
  /**
   * Capture every target in its own fresh browser context (isolated
   * storage). A target's own `isolateContext` takes precedence. Slower than
   * shared contexts; needed for per-shot storage seeds.
   */
  isolateContext?: boolean;
}

/**
 * Metadata for a single captured screenshot.
 */
export interface ScreenshotArtifact {
  url: string;
  path: string;
  viewport: string;
  width: number;
  height: number;
  fullPage: boolean;
  selector?: string;
  durationMs: number;
  httpStatus?: number;
}

/**
 * Details of a failed capture attempt.
 */
export interface CaptureFailure {
  url: string;
  viewport?: string;
  error: string;
}

/**
 * Result returned by `screencap()`.
 */
export interface CaptureResult {
  screenshots: ScreenshotArtifact[];
  failures: CaptureFailure[];
  discoveredUrls: string[];
  totalDurationMs: number;
  manifestPath?: string;
}
