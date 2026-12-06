# 0003 — Static hosting with a cross-origin isolation service worker

- Status: accepted
- Date: 2026-12-06

## Context

Multi-threaded WebAssembly needs `SharedArrayBuffer`, which browsers expose
only to cross-origin isolated documents (`COOP: same-origin`,
`COEP: require-corp`). GitHub Pages, the natural free host, cannot set
response headers.

## Decision

- Dev and preview servers send the headers (`vite.config.js`).
- `public/coi-serviceworker.js` (written for this project, same idea as the
  MIT `coi-serviceworker`) re-serves every same-scope response with the
  headers; `index.html` registers it and reloads once.
- No cross-origin runtime resources: three.js is bundled, examples are local.

## Consequences

- Works on any static host, including GitHub Pages.
- First visit reloads once; private browsing modes without service workers
  fall back to "isolation unavailable" (shown in the header).
- Hosts that can set headers should do so; the service worker is then inert.
