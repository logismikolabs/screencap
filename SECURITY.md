# Security Policy

## Supported versions

Only the latest release receives security fixes.

| Version | Supported |
| --- | --- |
| 0.1.0 | Yes |
| < 0.1.0 | No |

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Use
[GitHub private vulnerability reporting](https://github.com/logismikolabs/screencap/security/advisories/new),
or email logismikolabs@gmail.com if you cannot use GitHub reporting.
You get an acknowledgement, and fixes are coordinated before any
public disclosure.

## Scope notes

`screencap` runs a local browser, visits pages you point it at, and
handles authentication material you supply (`storageState` files, HTTP
headers, cookies, HTTP credentials). Reports are welcome for issues
such as credential leakage through manifests, logs, or error messages;
unsafe handling of downloaded content; and crashes or hangs triggered
by hostile or malformed pages.

Out of scope: vulnerabilities in Chromium or Playwright themselves
(report those upstream), and risks from pointing `screencap` at sites
you do not trust with the credentials you configured.
