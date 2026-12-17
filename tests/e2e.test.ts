import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { screencap } from '../src/index.js';

let server: Server;
let baseUrl: string;
let leakServer: Server;
let leakBaseUrl: string;
const leakAuthHeaders: string[] = [];
let tempRoot: string;

beforeAll(async () => {
  tempRoot = await mkdtemp(path.join(os.tmpdir(), 'screencap-test-'));

  leakServer = createServer((req, res) => {
    const auth = req.headers['x-test-auth'];
    if (typeof auth === 'string') leakAuthHeaders.push(auth);
    res.writeHead(200, { 'Content-Type': 'image/gif' });
    res.end(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));
  });
  await new Promise<void>((resolve) => {
    leakServer.listen(0, '127.0.0.1', () => {
      const addr = leakServer.address();
      if (addr && typeof addr === 'object') {
        leakBaseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });

  server = createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];

    if (reqPath === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(`User-agent: *\nSitemap: ${baseUrl}/custom-sitemap.xml\n`);
      return;
    }

    if (reqPath === '/custom-sitemap.xml') {
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      res.end(`<?xml version="1.0" encoding="UTF-8"?>
        <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
          <url><loc>${baseUrl}/from-robots</loc></url>
        </urlset>`);
      return;
    }

    if (reqPath === '/api/data') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
      return;
    }

    if (reqPath === '/sitemap.xml') {
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      res.end(`<?xml version="1.0" encoding="UTF-8"?>
        <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
          <url><loc>${baseUrl}/from-sitemap</loc></url>
        </urlset>`);
      return;
    }

    if (reqPath === '/protected') {
      if (req.headers['x-test-auth'] !== 'secret-token') {
        res.writeHead(401, { 'Content-Type': 'text/html' });
        res.end('<h1>Unauthorized</h1>');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body><h1>Protected Page</h1></body></html>');
      return;
    }

    const pages: Record<string, string> = {
      '/': `
        <html><body style="height: 1600px;">
          <h1>Home</h1>
          <nav>
            <a href="/about">About</a>
            <a href="/pricing">Pricing</a>
            <a href="/api/data">API Data</a>
            <a href="/blocked">Blocked</a>
            <a href="https://example.com/external">External</a>
          </nav>
        </body></html>`,
      '/about': `
        <html><body>
          <h1>About</h1>
          <a href="/team">Team</a>
        </body></html>`,
      '/team': `<html><body><h1>Team</h1></body></html>`,
      '/pricing': `
        <html><body>
          <section id="hero" style="width: 300px; height: 120px; background: #2563eb; color: white;">
            <h2>Pricing Hero</h2>
          </section>
        </body></html>`,
      '/from-sitemap': `<html><body><h1>From Sitemap</h1></body></html>`,
      '/from-robots': `<html><body><h1>From Robots Sitemap</h1></body></html>`,
      '/blocked': `<html><body><h1>Blocked</h1></body></html>`,
      '/seeded': `
        <html><body>
          <h1 id="seed-value">no-seed</h1>
          <p id="clock-year"></p>
          <script>
            document.getElementById('seed-value').textContent =
              localStorage.getItem('seed-key') ?? 'no-seed';
            document.getElementById('clock-year').textContent = String(new Date().getFullYear());
          </script>
        </body></html>`,
      '/seeded-b': `
        <html><body>
          <h1 id="seed-value">no-seed</h1>
          <script>
            document.getElementById('seed-value').textContent =
              localStorage.getItem('seed-key') ?? 'no-seed';
          </script>
        </body></html>`,
      '/leak': `
        <html><body>
          <h1>Leak test</h1>
          <img src="__LEAK_BASE__/pixel.gif" alt="" width="1" height="1">
        </body></html>`,
      '/pageerror': `
        <html><body>
          <h1>Boom page</h1>
          <script>throw new Error('seeded pageerror');</script>
        </body></html>`,
    };

    const html = pages[reqPath];
    if (!html) {
      res.writeHead(404, { 'Content-Type': 'text/html' });
      res.end('<h1>Not Found</h1>');
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html.replace('__LEAK_BASE__', leakBaseUrl));
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => leakServer.close(() => resolve()));
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(tempRoot, { recursive: true, force: true });
});

describe('screencap end-to-end', () => {
  it('auto-discovers pages via crawling + sitemap.xml and captures multiple viewports', async () => {
    const outDir = path.join(tempRoot, 'auto-discover');

    const result = await screencap({
      baseUrl,
      discover: {
        crawl: true,
        sitemap: true,
        exclude: ['/blocked'],
      },
      viewports: ['desktop', 'mobile'],
      outDir,
      concurrency: 2,
    });

    expect(result.failures).toEqual([]);
    expect(result.discoveredUrls.sort()).toEqual([
      `${baseUrl}/`,
      `${baseUrl}/about`,
      `${baseUrl}/from-robots`,
      `${baseUrl}/from-sitemap`,
      `${baseUrl}/pricing`,
      `${baseUrl}/team`,
    ]);

    // 6 pages * 2 viewports = 12 screenshots
    expect(result.screenshots).toHaveLength(12);

    for (const shot of result.screenshots) {
      const info = await stat(shot.path);
      expect(info.size).toBeGreaterThan(0);
    }

    expect(result.manifestPath).toBeDefined();
    const manifest = JSON.parse(await readFile(result.manifestPath!, 'utf8')) as {
      screenshots: unknown[];
      failures: unknown[];
    };
    expect(manifest.screenshots).toHaveLength(12);
    expect(manifest.failures).toHaveLength(0);
  }, 30000);

  it('captures user-provided pages with element selector, mask, hideSelectors, colorScheme, jpeg format, and auth headers', async () => {
    const outDir = path.join(tempRoot, 'explicit-pages');

    const result = await screencap({
      baseUrl,
      discover: false,
      pages: [
        { url: '/pricing', name: 'pricing-hero', selector: '#hero' },
        '/protected',
      ],
      format: 'jpeg',
      quality: 80,
      colorScheme: 'dark',
      animations: 'disabled',
      mask: ['h1'],
      hideSelectors: ['nav'],
      retries: 1,
      auth: {
        headers: {
          'x-test-auth': 'secret-token',
        },
      },
      outDir,
    });

    expect(result.failures).toEqual([]);
    expect(result.screenshots).toHaveLength(2);

    const heroShot = result.screenshots.find((s) => s.selector === '#hero');
    expect(heroShot).toBeDefined();
    expect(path.basename(heroShot!.path)).toBe('pricing-hero--desktop.jpeg');

    const protectedShot = result.screenshots.find((s) => s.url === `${baseUrl}/protected`);
    expect(protectedShot).toBeDefined();
    expect(protectedShot!.httpStatus).toBe(200);
  }, 30000);

  it('does not send auth headers to cross-origin subresource requests', async () => {
    const outDir = path.join(tempRoot, 'auth-origin-scope');
    leakAuthHeaders.length = 0;

    const result = await screencap({
      baseUrl,
      discover: false,
      pages: ['/leak'],
      auth: { headers: { 'x-test-auth': 'secret-token' } },
      waitUntil: 'networkidle',
      outDir,
    });

    expect(result.failures).toEqual([]);
    expect(leakAuthHeaders).toEqual([]);
  }, 30000);

  it('fails captures on HTTP error status when failOnHttpError is set', async () => {
    const outDir = path.join(tempRoot, 'http-error-gate');
    const result = await screencap({
      baseUrl,
      discover: false,
      pages: ['/does-not-exist'],
      failOnHttpError: true,
      outDir,
    });
    expect(result.screenshots).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0].error).toContain('HTTP 404');
  }, 30000);

  it('supports per-page init scripts, frozen clock, markers, stable frames, exact filenames, and page-error failures', async () => {
    const outDir = path.join(tempRoot, 'seeded-stable');

    const result = await screencap({
      baseUrl,
      discover: false,
      pages: [
        {
          url: '/seeded',
          filename: 'seeded-master.png',
          initScript: `localStorage.setItem('seed-key', 'from-seed');`,
          markerText: 'from-seed',
        },
        { url: '/about', filename: 'missing-marker.png', markerText: 'not-on-page' },
        '/pageerror',
      ],
      viewports: [{ name: 'phone', width: 440, height: 956, deviceScaleFactor: 3 }],
      fullPage: false,
      frozenTime: '2026-01-15T12:00:00Z',
      stableFrames: true,
      failOnPageError: true,
      retries: 0,
      outDir,
    });

    expect(result.screenshots).toHaveLength(1);
    expect(path.basename(result.screenshots[0].path)).toBe('seeded-master.png');
    const bytes = await readFile(result.screenshots[0].path);
    expect(bytes.length).toBeGreaterThan(0);
    // 440x956 CSS at dsf 3 is a 1320x2868 master.
    expect(result.screenshots[0].width).toBe(440);
    expect(result.screenshots[0].height).toBe(956);

    const failedUrls = result.failures.map((f) => f.url).sort();
    expect(failedUrls).toEqual([`${baseUrl}/about`, `${baseUrl}/pageerror`]);
    expect(result.failures.some((f) => f.error?.includes('Uncaught page error'))).toBe(true);
  }, 60000);

  it('isolates storage per target when isolateContext is set', async () => {
    const outDir = path.join(tempRoot, 'isolated');

    const result = await screencap({
      baseUrl,
      discover: false,
      pages: [
        {
          url: '/seeded',
          filename: 'seed-a.png',
          initScript: `localStorage.setItem('seed-key', 'first');`,
          markerText: 'first',
        },
        {
          url: '/seeded-b',
          filename: 'seed-b.png',
          markerText: 'no-seed',
        },
      ],
      viewports: ['desktop'],
      concurrency: 1,
      isolateContext: true,
      outDir,
    });

    expect(result.failures).toEqual([]);
    expect(result.screenshots).toHaveLength(2);
  }, 60000);
});
