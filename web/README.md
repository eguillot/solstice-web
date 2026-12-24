# web/

Static web application running the WebAssembly build of Solstice
(Vite, vanilla JavaScript, three.js).

| Path                          | Purpose                                                            |
| ----------------------------- | ------------------------------------------------------------------ |
| `index.html`                  | page layout, cross-origin isolation bootstrap                      |
| `src/main.js`                 | composition root: project state, UI wiring, run sequences          |
| `src/runner.js`               | one Worker per solstice invocation                                 |
| `src/solstice.worker.js`      | MEMFS setup, runs `main()`, returns output files                   |
| `src/editor.js`               | CodeMirror editor, YAML warnings, Solstice error locations         |
| `src/sceneeditor.js`          | scene editor mode: solstice-gui, loaded on demand (ADR 0012)       |
| `src/parsers.js`              | pure parsers of Solstice outputs                                   |
| `src/results.js`              | results tables and CSV export                                      |
| `src/progress.js`             | run progress: sun positions done, time left (pure)                 |
| `src/viewer.js`               | three.js view (geometry, flux maps, paths)                         |
| `src/fluxmap.js`              | flux maps in 2D: layouts, raster, totals, CSV (pure)               |
| `src/fluxmap-png.js`          | flux map PNG layout on a canvas (colour bar, rulers, region)       |
| `src/colormap.js`             | flux map colour palettes (pure)                                    |
| `src/mapreader.js`            | flux map reader dialog: view, palette, range, value, region        |
| `src/units.js`                | flux density unit: W/m² or suns (pure)                             |
| `src/sceneframes.js`          | frames of the scene's entities and shapes, from its YAML (pure)    |
| `src/share.js`                | share links: project <-> compressed URL fragment (pure)            |
| `src/zip.js`, `projectzip.js` | ZIP files, project <-> zip with its manifest (pure)                |
| `src/sunargs.js`              | sun positioning arguments, validation (pure)                       |
| `src/spa.js`, `spa-tables.js` | NREL Solar Position Algorithm (pure)                               |
| `src/localtime.js`            | time zones to UTC, solar noon (pure)                               |
| `src/examples/`               | bundled example projects                                           |
| `public/coi-serviceworker.js` | COOP/COEP headers on static hosts                                  |
| `public/solstice/`            | build output of `../wasm/build.sh` (git-ignored)                   |
| `tests/`                      | unit tests (`node --test`), fixtures, `e2e/` Playwright smoke test |

```sh
npm install
npm run dev        # http://localhost:5173
npm test
npm run lint
npm run build
npm run test:e2e
```

Architecture: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md).
