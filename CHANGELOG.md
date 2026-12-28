# Changelog

All notable changes to this project will be documented in this file.

## 0.1.0 - 2026-12-15

Versioning reset: earlier 0.2.0 and 0.3.0 releases are withdrawn. Everything below ships in 0.1.0.

- Initial release of `screencap`: hybrid page discovery (in-browser BFS link crawling plus `sitemap.xml`, `<sitemapindex>`, and `robots.txt` `Sitemap:` directives, with include/exclude filters), multi-viewport capture (`desktop`, `tablet`, `mobile`, or custom `WxH`), full-page and element-selector screenshots, masking, and authentication via `storageState`, headers, cookies, and HTTP credentials.
- Machine-readable `manifest.json` output, TypeScript API, and CLI.
- Seeded, clock-frozen, stable-frame capture: per-page `initScript` seeds (global option or per-target override, including a factory form), plus `markerText` visibility assertions and exact per-target `filename` overrides.
- `frozenTime`: freeze the page clock at an ISO instant or epoch ms before navigation (with a Date-freeze fallback).
- `stableFrames`: shoot viewport captures until two consecutive frames are identical (bounded), so late hydration does not land in the image.
- `failOnPageError`: fail a capture when the page raises an uncaught error, with `ignorePageErrors` filters for known noise.
- Per-target context isolation: `isolateContext` captures a target in its own fresh browser context (isolated storage), with a matching top-level option that targets can override.
- CLI flags: `--seed-file`, `--frozen-time`, `--stable-frames`, `--fail-on-page-error`, `--pages-file`, `--storage-state`, `--header`.
- Published to npm as `@logismikolabs/screencap` (v0.1.0).
