# Contributing to screencap

Thank you for your interest in contributing to `screencap`!

## Development Setup

1. Ensure Node.js `>= 20.0.0` is installed.
2. Run:

```bash
npm install
npx playwright install chromium
npm run typecheck
npm run build
npm test
```

## Adding a Feature or Fix

- **Capture behavior:** implement in `src/capture.ts` with types in `src/types.ts`; mirror new options in the CLI (`src/cli.ts`, including `HELP_TEXT`) and in the README API and CLI tables.
- **Discovery:** keep link crawling, sitemap parsing, and robots handling in `src/discover.ts`, URL helpers in `src/url.ts`, with unit tests in `tests/`.
- **Docs site:** update `docs/index.html` when a feature changes what users see (for example new capture options); keep version strings, benchmark figures, and install commands in sync with `package.json` and the latest GitHub Release.
- **Style:** never use em dashes (`U+2014`) in prose, comments, or documentation. Always run `npm run typecheck`, `npm run build`, and `npm test` before opening a PR.
