---
name: verify
description: Checks to run before declaring a change done in solstice-web, and how to read their failures — lint, parser unit tests, production build, Playwright smoke test, upstream reference tests of the WebAssembly build.
---

# Verifying a change

## Always (web/)

```sh
cd web
npm run lint          # ESLint + Prettier; fix with npm run format
npm test              # unit tests of the modules without DOM
npm run build         # production build
npm run test:e2e      # needs web/public/solstice/ (run ./wasm/build.sh once)
```

`test:e2e` uses Playwright's Chromium; set `CHROMIUM_PATH` to a preinstalled
Chromium binary if `npx playwright install chromium` is not possible (in a
Claude Code cloud session: `ls /opt/pw-browsers/chromium-*/chrome-linux64/chrome`).
The e2e test prints one `ok …` line per step: grep them to see what ran.

- **Lint covers `web/` and the Node.js scripts outside it**, not the root
  docs (see `AGENTS.md`, *Working here*).
- **Look at images.** `SAVE_MAP_PNG=<file>` and `SAVE_READER_PNG=<file>` make
  the e2e test write the flux map PNGs it exports; open them.
  `SAVE_SCENE_EDITOR_PNG` and `SAVE_SCENE_EDITOR_PHONE_PNG`: the scene
  editor, on a desktop and a phone. For anything
  else, a throwaway Playwright script in `web/tests/.x.tmp.mjs` (vite
  `preview({ preview: { port: 0 } })` on the build, then `chromium.launch`)
  and a screenshot; delete the script afterwards.
- **Displayed values are formatted**: counts with narrow no-break spaces
  (U+202F, `1 000 000` in *Realisations*), flux in the chosen unit. Assert
  on the text shown, and on plain digits where the project saves them.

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
