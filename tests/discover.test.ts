import { describe, expect, it } from 'vitest';
import { parseCliArgs } from '../src/cli.js';
import { isAllowedByRobots, parseRobotsSitemaps, parseRobotsTxt, parseSitemapXml } from '../src/discover.js';

describe('sitemap & CLI parsing', () => {
  it('parses urlset XML with entities and CDATA', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>http://localhost:3000/</loc></url>
        <url><loc><![CDATA[http://localhost:3000/search?a=1&b=2]]></loc></url>
        <url><loc>http://localhost:3000/docs?x=1&amp;y=2</loc></url>
      </urlset>`;

    const parsed = parseSitemapXml(xml);
    expect(parsed.childSitemaps).toEqual([]);
    expect(parsed.urls).toEqual([
      'http://localhost:3000/',
      'http://localhost:3000/search?a=1&b=2',
      'http://localhost:3000/docs?x=1&y=2',
    ]);
  });

  it('parses sitemapindex XML', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <sitemap><loc>http://localhost:3000/sitemap-blog.xml</loc></sitemap>
        <sitemap><loc>http://localhost:3000/sitemap-docs.xml</loc></sitemap>
      </sitemapindex>`;

    const parsed = parseSitemapXml(xml);
    expect(parsed.urls).toEqual([]);
    expect(parsed.childSitemaps).toEqual([
      'http://localhost:3000/sitemap-blog.xml',
      'http://localhost:3000/sitemap-docs.xml',
    ]);
  });

  it('parses Sitemap directives from robots.txt', () => {
    const robots = `
      User-agent: *
      Disallow: /admin
      Sitemap: https://example.com/sitemap_index.xml
      sitemap: https://example.com/blog-sitemap.xml
    `;
    expect(parseRobotsSitemaps(robots)).toEqual([
      'https://example.com/sitemap_index.xml',
      'https://example.com/blog-sitemap.xml',
    ]);
  });

  it('parses robots.txt Disallow and Allow rules with wildcards and longest-match precedence', () => {
    const rules = parseRobotsTxt(`
      User-agent: Googlebot
      Disallow: /only-googlebot

      User-agent: *
      Disallow: /admin
      Disallow: /*.pdf$
      Allow: /admin/public
    `);
    expect(isAllowedByRobots('https://example.com/admin', rules)).toBe(false);
    expect(isAllowedByRobots('https://example.com/admin/users', rules)).toBe(false);
    expect(isAllowedByRobots('https://example.com/admin/public', rules)).toBe(true);
    expect(isAllowedByRobots('https://example.com/only-googlebot', rules)).toBe(true);
    expect(isAllowedByRobots('https://example.com/docs/file.pdf?x=1', rules)).toBe(true);
    expect(isAllowedByRobots('https://example.com/docs/file.pdf', rules)).toBe(false);
    expect(isAllowedByRobots('https://example.com/about', rules)).toBe(true);
  });

  it('parses CLI arguments into ScreencapOptions', async () => {
    const { help, version, options } = await parseCliArgs([
      '--url',
      'http://localhost:3000',
      '--pages',
      '/about,/pricing',
      '--out',
      './shots',
      '--viewports',
      'desktop,1280x720',
      '--no-full-page',
      '--format',
      'jpeg',
      '--quality',
      '85',
      '--header',
      'Authorization: Bearer abc',
      '--exclude',
      '/admin/**',
      '--max-pages',
      '25',
      '--color-scheme',
      'dark',
      '--animations',
      'allow',
      '--mask',
      '.timestamp',
      '--hide',
      '.cookie-banner',
      '--retries',
      '2',
      '--ignore-https-errors',
    ]);

    expect(help).toBe(false);
    expect(version).toBe(false);
    expect(options.baseUrl).toBe('http://localhost:3000');
    expect(options.pages).toEqual(['/about', '/pricing']);
    expect(options.outDir).toBe('./shots');
    expect(options.viewports).toEqual(['desktop', { name: '1280x720', width: 1280, height: 720 }]);
    expect(options.fullPage).toBe(false);
    expect(options.format).toBe('jpeg');
    expect(options.quality).toBe(85);
    expect(options.colorScheme).toBe('dark');
    expect(options.animations).toBe('allow');
    expect(options.mask).toEqual(['.timestamp']);
    expect(options.hideSelectors).toEqual(['.cookie-banner']);
    expect(options.retries).toBe(2);
    expect(options.ignoreHTTPSErrors).toBe(true);
    expect(options.auth?.headers).toEqual({ Authorization: 'Bearer abc' });
    expect(options.discover).toEqual({
      crawl: true,
      sitemap: true,
      maxPages: 25,
      exclude: ['/admin/**'],
    });
  });
});
