---
name: verify
description: Checks to run before declaring a change done in solstice-web, and how to read their failures — lint, parser unit tests, production build, Playwright smoke test, upstream reference tests of the WebAssembly build.
---

# Verifying a change

## Always (web/)

```sh
cd web
npm run lint          # ESLint + Prettier; fix with npm run format
npm test              # parser unit tests
npm run build         # production build
npm run test:e2e      # needs web/public/solstice/ (run ./wasm/build.sh once)
```

`test:e2e` uses Playwright's Chromium; set `CHROMIUM_PATH` to a preinstalled
Chromium binary if `npx playwright install chromium` is not possible.

## When wasm/ changed

```sh
./wasm/build.sh
./tests/reference.sh  # 9 cases, all must PASS
```

A `FAIL` means a Monte Carlo estimate left the reference uncertainty interval:
the build is wrong (bad patch, symbol clash, flags), not "noise". Look at the
log printed under the failing case, then reproduce with
`node wasm/solstice-node.mjs` in `wasm/.work/src/solstice/yaml`.

## Reading failures

| Failure | Look at |
| --- | --- |
| e2e: `page is not cross-origin isolated` | COOP/COEP headers in `vite.config.js` / service worker |
| e2e: status shows `Error:` | the log tab text is in the assertion; reproduce the command with the CLI wrapper |
| e2e: console errors | a 404 (missing public asset) or an exception in `main.js` |
| parser test | did the Solstice output format change? `solstice-outputs` skill |

## Manual check for UI changes

Run `npm run dev`, load each example, simulate, switch flux map fields, render
an image from the 3D viewpoint. Attach a screenshot to the PR.
