import { describe, expect, it } from 'vitest';
import {
  buildScreenshotFilename,
  isLikelyAssetUrl,
  isSameOrigin,
  matchesUrlFilters,
  normalizeUrl,
  resolveViewports,
} from '../src/url.js';
import { VIEWPORT_PRESETS } from '../src/types.js';

describe('url utilities', () => {
  it('normalizes URLs, strips hashes by default, and deduplicates trailing slashes', () => {
    expect(normalizeUrl('/about/', 'http://localhost:3000')).toBe('http://localhost:3000/about');
    expect(normalizeUrl('/about#team', 'http://localhost:3000')).toBe('http://localhost:3000/about');
    expect(normalizeUrl('/', 'http://localhost:3000')).toBe('http://localhost:3000/');
    expect(normalizeUrl('mailto:test@example.com', 'http://localhost:3000')).toBeNull();
    expect(normalizeUrl('javascript:void(0)', 'http://localhost:3000')).toBeNull();
  });

  it('respects stripQuery and stripHash options', () => {
    expect(
      normalizeUrl('/search?q=test#top', 'http://localhost:3000', {
        stripQuery: true,
        stripHash: true,
      }),
    ).toBe('http://localhost:3000/search');

    expect(
      normalizeUrl('/search?q=test#top', 'http://localhost:3000', {
        stripQuery: false,
        stripHash: false,
      }),
    ).toBe('http://localhost:3000/search?q=test#top');
  });

  it('checks same-origin correctly', () => {
    expect(isSameOrigin('http://localhost:3000/a', 'http://localhost:3000')).toBe(true);
    expect(isSameOrigin('http://localhost:4000/a', 'http://localhost:3000')).toBe(false);
    expect(isSameOrigin('https://example.com/a', 'http://localhost:3000')).toBe(false);
  });

  it('detects static asset URLs', () => {
    expect(isLikelyAssetUrl('http://localhost:3000/logo.png')).toBe(true);
    expect(isLikelyAssetUrl('http://localhost:3000/app.js')).toBe(true);
    expect(isLikelyAssetUrl('http://localhost:3000/about')).toBe(false);
    expect(isLikelyAssetUrl('http://localhost:3000/docs/v1.0')).toBe(false);
  });

  it('filters URLs with include and exclude patterns', () => {
    const url = 'http://localhost:3000/blog/hello-world';
    expect(matchesUrlFilters(url, ['/blog/**'], undefined)).toBe(true);
    expect(matchesUrlFilters(url, ['/docs/**'], undefined)).toBe(false);
    expect(matchesUrlFilters(url, ['/blog/**'], ['**/hello-*'])).toBe(false);
    expect(matchesUrlFilters(url, undefined, [/\/admin/])).toBe(true);
  });

  it('matches unanchored globs and directory patterns with or without a trailing path', () => {
    expect(matchesUrlFilters('http://localhost:3000/blog/post', ['blog/**'], undefined)).toBe(true);
    expect(matchesUrlFilters('http://localhost:3000/admin', ['/admin/**'], undefined)).toBe(true);
    expect(matchesUrlFilters('http://localhost:3000/admin/users', ['/admin/**'], undefined)).toBe(true);
    expect(matchesUrlFilters('http://localhost:3000/admin', ['/admin*'], undefined)).toBe(true);
    expect(matchesUrlFilters('http://localhost:3000/blog/post', ['/docs/**'], undefined)).toBe(false);

    const globalRegex = /\/blog\//g;
    expect(matchesUrlFilters('http://localhost:3000/blog/a', undefined, [globalRegex])).toBe(false);
    expect(matchesUrlFilters('http://localhost:3000/blog/b', undefined, [globalRegex])).toBe(false);
  });

  it('builds filesystem-safe screenshot filenames', () => {
    expect(buildScreenshotFilename('http://localhost:3000/', 'desktop', 'png')).toBe(
      'index--desktop.png',
    );
    expect(buildScreenshotFilename('http://localhost:3000/docs/getting-started', 'mobile', 'jpeg')).toBe(
      'docs_getting-started--mobile.jpeg',
    );
    expect(buildScreenshotFilename('http://localhost:3000/a', 'desktop', 'png', 'Home Hero')).toBe(
      'Home_Hero--desktop.png',
    );
  });

  it('resolves viewport presets and custom configs, and rejects invalid ones', () => {
    expect(resolveViewports()).toEqual([VIEWPORT_PRESETS.desktop]);
    const custom = { name: 'wide', width: 1920, height: 1080 };
    expect(resolveViewports(['mobile', custom])).toEqual([VIEWPORT_PRESETS.mobile, custom]);
    expect(() => resolveViewports(['unknown' as keyof typeof VIEWPORT_PRESETS])).toThrow(
      /Unknown viewport preset/,
    );
    expect(() => resolveViewports([{ name: 'bad', width: 0, height: 800 }])).toThrow(
      /width and height must be positive/,
    );
  });
});
