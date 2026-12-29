<p align="center">
  <img src="./assets/social-preview.jpg" alt="screencap by Logismiko Labs: Full-app screenshot capture & auto-discovery" width="100%" />
</p>

# screencap

> Automated full-app screenshot capture for web apps: auto-discover pages via link crawling & sitemaps or supply your own list, across any viewport.

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-7.0-3178C6?logo=typescript&logoColor=white" alt="TypeScript 7.0" />
  <img src="https://img.shields.io/badge/Playwright-1.66-2EAD33?logo=playwright&logoColor=white" alt="Playwright 1.66" />
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white" alt="Node.js >= 20" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-0D9488" alt="License: MIT" /></a>
  <a href="https://github.com/logismikolabs"><img src="https://img.shields.io/badge/by-Logismiko_Labs-0B1220?logo=github&logoColor=2DD4BF" alt="by Logismiko Labs" /></a>
  <a href="https://github.com/logismikolabs/screencap/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/logismikolabs/screencap/ci.yml?branch=main" alt="CI" /></a>
  <a href="https://github.com/logismikolabs/screencap/releases"><img src="https://img.shields.io/github/v/release/logismikolabs/screencap" alt="Latest release" /></a>
</p>

<p align="center">
  <a href="https://logismikolabs.github.io/screencap/"><img src="https://img.shields.io/badge/Documentation-334155?style=for-the-badge" alt="Documentation" /></a>
  <a href="#quick-start"><img src="https://img.shields.io/badge/Quick_Start-0F766E?style=for-the-badge" alt="Quick Start" /></a>
  <a href="#benchmarks"><img src="https://img.shields.io/badge/Benchmarks-334155?style=for-the-badge" alt="Benchmarks" /></a>
  <a href="#cli-reference"><img src="https://img.shields.io/badge/CLI_Reference-334155?style=for-the-badge" alt="CLI Reference" /></a>
</p>

`screencap` is a fast, Playwright-powered TypeScript library and CLI for capturing screenshots across every page of a web application. Whether you need visual regression baselines, design review decks, documentation assets, or multi-viewport audits, `screencap` handles page discovery, authentication, concurrency, and deterministic rendering out of the box.

---

## Features

- **Hybrid Page Discovery**: Combines in-browser BFS link crawling (works on SPAs and JS-rendered navigation) with `sitemap.xml`, `<sitemapindex>`, and `robots.txt` `Sitemap:` directives.
- **Explicit & Custom Targets**: Provide raw URLs, relative paths, `--pages-file`, or per-page `PageTarget` overrides (`name`, `selector`, `fullPage`, `waitForSelector`, `waitForTimeout`).
- **Multi-Viewport Presets & Custom Sizes**: Built-in `desktop` (`1440×900`), `tablet` (`768×1024`), and `mobile` (`390×844`) presets with device scale factor and touch emulation, plus arbitrary `WxH` or `ViewportConfig` definitions.
- **Full-Page & Element Capture**: Capture full scrollable pages, above-the-fold viewports, or targeted CSS selectors.
- **Deterministic Visuals**: Disables CSS animations by default, supports `colorScheme` (`light` / `dark`), `mask` locators for dynamic regions, and `hideSelectors` for banners/widgets.
- **Seeded, Clock-Frozen, Stable Capture**: Per-page `initScript` seeds (for example `localStorage` state), a `frozenTime` clock, `markerText` visibility assertions, exact `filename` overrides, optional stable-frame shooting for reproducible masters, and per-target `isolateContext` for fresh-context captures.
- **Authentication Ready**: Supports Playwright `storageState` JSON files, custom HTTP headers, cookies, HTTP Basic/Digest credentials, and `ignoreHTTPSErrors` for local dev servers.
- **Structured Output**: Writes collision-safe filenames and a machine-readable `manifest.json` summarizing every artifact, HTTP status, timing, and failure.

---

## How It Works

<p align="center">
  <img src="./assets/architecture.jpg" alt="screencap workflow: Input, Discover, Capture, Output" width="100%" />
</p>

---

## Installation

Install from npm (Playwright comes from the npm registry), then install Chromium once:

```bash
npm install -D @logismikolabs/screencap
npx playwright install chromium
```

Or run it without installing it first:

```bash
npx @logismikolabs/screencap --help
```

Or run directly from source:

```bash
git clone https://github.com/logismikolabs/screencap.git
cd screencap
npm install
npx playwright install chromium
npm run build
```

## GitHub Actions

```yaml
- uses: logismikolabs/screencap@v0.1.0
  with:
    args: --url http://localhost:3000 --viewports desktop,mobile --out ./screenshots
```

The action installs Chromium before it runs. `args` is passed straight to the `screencap` CLI, and `version` selects the npm release to run (default `latest`).

---

## Quick Start

### CLI

```bash
# Auto-discover all pages and capture desktop + mobile screenshots
npx screencap --url https://awesome-apps.amplify.app/ --viewports desktop,mobile --out ./screenshots

# Capture specific pages with dark mode and an element selector
npx screencap --url http://localhost:3000 --pages /,/pricing --selector "#hero" --color-scheme dark
```

### Programmatic API

```ts
import { screencap } from '@logismikolabs/screencap';

const result = await screencap({
  baseUrl: 'https://awesome-apps.amplify.app/',
  discover: {
    crawl: true,
    sitemap: true,
    maxPages: 50,
    maxDepth: 3,
    exclude: ['/admin/**'],
  },
  viewports: ['desktop', 'tablet', 'mobile'],
  concurrency: 4,
  outDir: './screenshots',
});

console.log(`Captured ${result.screenshots.length} screenshots in ${result.totalDurationMs}ms`);
console.log(`Manifest written to ${result.manifestPath}`);
```

---

## Benchmarks

Measured against [`https://awesome-apps.amplify.app/`](https://awesome-apps.amplify.app/) (26 live pages) using `screencap` v0.1.0 with Playwright `1.66.0` (Chromium headless) on Node.js `v24.22.3` (Windows):

| Benchmark | Pages / Shots | Concurrency | Total Time | Avg Speed | Output Size | Failures |
| --- | --- | --- | --- | --- | --- | --- |
| **Auto-Discovery** (`crawl` + `sitemap`) | 26 pages | 1 | 6.39 s | 246 ms/page | n/a | 0 |
| **Desktop Capture (Sequential)** | 26 shots (`1440×900`) | 1 | 23.35 s | 898 ms/page | 8.76 MB | 0 |
| **Desktop Capture (Concurrent)** | 26 shots (`1440×900`) | 4 | **7.69 s** | **296 ms/page** | 8.85 MB | 0 |
| **Multi-Viewport** (`desktop`, `tablet`, `mobile`) | 78 shots | 4 | 29.65 s | 380 ms/shot | 58.34 MB | 0 |

- Increasing `concurrency` from `1` to `4` reduced 26-page desktop capture time from **23.35 s** to **7.69 s** (**3.04x speedup**).
- Discovery skips heavy `image`, `media`, and `font` assets and filters non-HTML responses (`content-type`), keeping crawl overhead low while still executing client-side routing.

---

## API Reference

### `screencap(options: ScreencapOptions): Promise<CaptureResult>`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `baseUrl` | `string` | `undefined` | Base URL for discovery and resolving relative `pages`. |
| `pages` | `Array<string \| PageTarget>` | `[]` | Explicit URLs or `PageTarget` objects to capture. |
| `discover` | `boolean \| Partial<DiscoverOptions>` | `true` if `baseUrl` set & `pages` empty | Auto-discover pages via crawling and sitemaps. |
| `outDir` | `string` | `'./screenshots'` | Output directory for screenshots and `manifest.json`. |
| `viewports` | `Array<ViewportConfig \| 'desktop' \| 'tablet' \| 'mobile'>` | `['desktop']` | Viewports to capture for each page. |
| `fullPage` | `boolean` | `true` | Capture full scrollable page (ignored when `selector` is set). |
| `selector` | `string` | `undefined` | Default CSS selector to capture an element instead of the page. |
| `format` | `'png' \| 'jpeg'` | `'png'` | Output image format. |
| `quality` | `number` | `undefined` | JPEG quality (`0–100`), used only when `format: 'jpeg'`. |
| `concurrency` | `number` | `4` | Number of concurrent pages captured per viewport. |
| `timeout` | `number` | `30000` | Navigation and screenshot timeout in ms. |
| `waitUntil` | `'load' \| 'domcontentloaded' \| 'networkidle' \| 'commit'` | `'networkidle'` | Navigation readiness event. |
| `waitForSelector` | `string` | `undefined` | Wait for CSS selector to become visible before capture. |
| `waitForTimeout` | `number` | `undefined` | Extra delay in ms after load before capture. |
| `colorScheme` | `'light' \| 'dark' \| 'no-preference'` | `undefined` | Emulate `prefers-color-scheme`. |
| `animations` | `'disabled' \| 'allow'` | `'disabled'` | Freeze CSS animations/transitions during capture. |
| `mask` | `string[]` | `[]` | CSS selectors to mask during capture. |
| `pageTargetMeta` | n/a | n/a | `PageTarget` entries also accept `markerText`, `filename`, `waitForSelector`, `waitForTimeout`, `initScript`, `selector`, `fullPage`, and `isolateContext`. |
| `initScript` | `string \| ((target) => string \| undefined)` | `undefined` | Browser script run before navigation (per-page seeds); a target's own `initScript` takes precedence. |
| `frozenTime` | `string \| number` | `undefined` | Freeze the page clock at this instant (ISO string or epoch ms) before navigation. |
| `stableFrames` | `boolean` | `false` | Shoot viewport captures until two consecutive frames are identical (bounded), so late hydration does not land in the image. |
| `failOnPageError` | `boolean` | `false` | Fail a capture when the page raises an uncaught error. |
| `failOnHttpError` | `boolean` | `false` | Fail a capture when the page responds with an HTTP error status (4xx/5xx). |
| `ignorePageErrors` | `string[]` | `[]` | Substrings of page-error messages to ignore when `failOnPageError` is set. |
| `isolateContext` | `boolean` | `false` | Capture each target in a fresh browser context (isolated storage); a target's own `isolateContext` takes precedence. |
| `hideSelectors` | `string[]` | `[]` | CSS selectors hidden via `visibility: hidden !important`. |
| `retries` | `number` | `0` | Retry count for failed page captures. |
| `ignoreHTTPSErrors` | `boolean` | `false` | Ignore TLS certificate errors (useful for local dev servers). |
| `auth` | `AuthConfig` | `undefined` | `storageState`, `headers`, `cookies`, or `httpCredentials`. |
| `headless` | `boolean` | `true` | Run Chromium headless (`false` for debugging). |
| `writeManifest` | `boolean` | `true` | Write `manifest.json` in `outDir`. |
| `onProgress` | `(event: ProgressEvent) => void` | `undefined` | Progress callback for `discover` and `capture` phases. |

### `discoverPages(options)`

Standalone helper to discover same-origin URLs without capturing screenshots:

```ts
import { discoverPages } from '@logismikolabs/screencap';

const urls = await discoverPages({
  baseUrl: 'https://awesome-apps.amplify.app/',
  crawl: true,
  sitemap: true,
  robotsTxt: true,
  stripQuery: false,
  stripHash: true,
  maxPages: 100,
  maxDepth: 3,
  include: ['/apps/**'],
  exclude: ['**/delete-account'],
});
```

Also exported: `crawlPages`, `fetchSitemapUrls`, `parseSitemapXml`, `parseRobotsSitemaps`, `VIEWPORT_PRESETS`, and URL helpers (`normalizeUrl`, `isSameOrigin`, `matchesUrlFilters`, `isLikelyAssetUrl`, `buildScreenshotFilename`, `resolveViewports`).

### Authentication & Dynamic Content Example

```ts
import { screencap } from '@logismikolabs/screencap';

await screencap({
  baseUrl: 'https://app.example.com',
  discover: false,
  pages: [
    { url: '/dashboard', name: 'dashboard', waitForSelector: '[data-loaded="true"]' },
    { url: '/settings', name: 'settings-form', selector: 'form#profile' },
  ],
  auth: {
    storageState: './playwright-auth.json',
    headers: { Authorization: 'Bearer <token>' },
  },
  mask: ['[data-testid="clock"]', '.user-avatar'],
  hideSelectors: ['#cookie-banner', '.intercom-launcher'],
  colorScheme: 'dark',
  retries: 1,
  outDir: './artifacts/screenshots',
});
```

---

## CLI Reference

```text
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
```

---

## Output & Manifest

Each run saves screenshots named `<slug>--<viewport>.<ext>` (for example `index--desktop.png`, `apps_trip-wallet--mobile.png`) alongside `manifest.json`:

```json
{
  "generatedAt": "2026-12-13T21:30:00.000Z",
  "totalDurationMs": 7220,
  "discoveredUrls": ["https://awesome-apps.amplify.app/", "..."],
  "screenshots": [
    {
      "url": "https://awesome-apps.amplify.app/",
      "path": "/abs/path/to/screenshots/index--desktop.png",
      "viewport": "desktop",
      "width": 1440,
      "height": 900,
      "fullPage": true,
      "durationMs": 412,
      "httpStatus": 200
    }
  ],
  "failures": []
}
```

---

## Ecosystem

- [screencheck](https://github.com/logismikolabs/screencheck): visual QA and consistency review built on screencap captures, with local heuristics, baseline diffing, and Vision LLM review.
- [pngtool](https://github.com/logismikolabs/pngtool): zero-dependency PNG primitives (decode, dHash, diffing, tiling) extracted from screencheck for screenshot pipelines.
- Benchmark write-up: [26 pages in 7.69 seconds](https://logismikolabs.github.io/writing/26-pages-in-7-69-seconds.html) covers the method behind the Benchmarks section above.
- Need help capturing or testing a web app at scale? See [Logismiko Labs services](https://logismikolabs.com/#services).

## Development

```bash
npm run typecheck   # Type-check with TypeScript
npm run build       # Compile ESM + .d.ts declarations to dist/
npm test            # Run unit & end-to-end tests with Vitest
```

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for release history.

## License

MIT © [logismikolabs](https://github.com/logismikolabs)

---

<p align="center">
  <a href="https://github.com/logismikolabs">
    <img src="./assets/logismikolabs.jpg" alt="Logismiko Labs: Measured tools for shipping software." width="560" />
  </a>
</p>
<p align="center">
  Built and maintained by <a href="https://github.com/logismikolabs"><strong>Logismiko Labs</strong></a> · <a href="mailto:logismikolabs@gmail.com">logismikolabs@gmail.com</a>
</p>
