# Agent guide — solstice-web

## Project in five lines

solstice-web runs [Solstice](https://www.meso-star.com/solstice/solstice.html), the
Monte Carlo simulator of concentrated solar plants developed by Méso-Star with
PROMES-CNRS (UPR 8521), **in the browser** (credits and references: README). The real
C code and its dependency chain are compiled to WebAssembly with Emscripten
(`wasm/`), and a static web app (`web/`) edits a project, runs `solstice` in Web
Workers and displays results, flux maps, paths and rendered images.
Docs live in [`docs/`](docs/): start with `ARCHITECTURE.md` and `WASM_BUILD.md`.

## Commands

```sh
./wasm/build.sh            # build web/public/solstice/solstice.{mjs,wasm} (first run ~10 min)
./tests/reference.sh       # upstream reference cases against the wasm build
node wasm/solstice-node.mjs [solstice options] scene.yaml   # wasm build as a CLI

cd web
npm install                # install
npm run dev                # dev server (http://localhost:5173), COOP/COEP headers on
npm test                   # parser unit tests (node --test)
npm run lint               # ESLint + Prettier check
npm run build              # production build in web/dist/
npm run test:e2e           # headless Chromium on the production build (CHROMIUM_PATH optional)
npm run format             # Prettier write + ESLint fix
```

## Map

| Path | Purpose |
| --- | --- |
| `wasm/build.sh` | fetch pinned sources, apply patches, build every library statically, link `solstice.mjs/.wasm` |
| `wasm/patches/` | minimal portability patches, one `<dir>.patch` per source tree |
| `wasm/solstice-node.mjs` | Node.js CLI wrapper (NODEFS mount of the host file system) |
| `wasm/.work/` | git-ignored: sources, builds, install prefix |
| `tests/reference.sh` | native upstream test driver + wasm build on `yaml/*.ref`, then `tests/sun-position.mjs` |
| `CITATION.cff` | citation metadata; version and date updated with each release |
| `scripts/release-notes.sh` | release notes of a version, from its `CHANGELOG.md` section (used by the Release workflow) |
| `tests/sun-position.mjs` | `-A psa\|meeus` sun positions of the wasm build against JPL Horizons (`meeus`: known offset) |
| `web/src/main.js` | composition root: UI wiring, run orchestration |
| `web/src/project.js` | project state: files, scene and receivers roles, open file, import dates; every change to them (no DOM) |
| `web/src/runplan.js` | command line of every invocation (geometry, simulation, paths, rendering), Options checks (no DOM) |
| `web/src/runner.js` | main-thread side of a run: one Worker per solstice invocation |
| `web/src/solstice.worker.js` | writes files to MEMFS, runs solstice, returns outputs |
| `web/src/editor.js` | CodeMirror 6 editor (ADR 0009): YAML warnings, Solstice error locations |
| `web/src/parsers.js` | pure parsers: simulation output, OBJ, VTK, PPM, error locations (no DOM) |
| `web/src/results.js` | HTML tables of simulation results |
| `web/src/fluxmap.js` | flux maps in 2D: totals, layouts (plane, unwrapped cylinder, projected), raster, point lookup, region of interest, CSV rows (no DOM) |
| `web/src/fluxmap-png.js` | flux map PNG on a canvas: every map of a field, or the reader's view (turns, region); colour bar, rulers in metres, captions |
| `web/src/mapreader.js`, `colormap.js`, `units.js` | flux map reader dialog (receiver and map, palette, range, turns, mirrors, zoom, axes marker, value under the pointer, region of interest); colour palettes and flux units, W/m² or suns (no DOM) |
| `web/src/sceneframes.js` | scene file read as YAML (editor's grammar); frames of entities and shapes composed as Solstice does, pivots flagged (no DOM) |
| `web/src/share.js` | share links: project in the URL fragment (ADR 0007) |
| `web/build-info.mjs`, `web/src/provenance.js` | build version, commit and Solstice revision (injected by Vite); provenance of results in exports (AUD-03, no DOM) |
| `web/src/storage.js` | project persistence in IndexedDB, legacy localStorage migration (ADR 0011, no DOM) |
| `web/src/zip.js`, `projectzip.js` | ZIP files; project as a zip with a manifest (ADR 0010, no DOM) |
| `web/src/bytes.js`, `paths.js` | base64 and (de)compression streams; project file paths, checked everywhere a name enters the project (no DOM) |
| `web/src/sunargs.js` | sun positioning arguments (-D, or -A -L -T), validated (no DOM) |
| `web/src/spa.js` | NREL Solar Position Algorithm; periodic terms in `spa-tables.js` (no DOM) |
| `web/src/localtime.js` | time zones (UTC, offsets, IANA via `Intl`) to UTC, solar noon (no DOM) |
| `web/src/progress.js` | sun positions grouped into invocations, progress, time left (no DOM) |
| `web/src/viewer.js` | three.js view: geometry, flux maps, paths |
| `web/src/examples/` | bundled example projects + `index.js` registry |
| `web/public/coi-serviceworker.js` | adds COOP/COEP headers on static hosts |
| `web/tests/` | parser unit tests, `fixtures/` (real Solstice outputs), `e2e/` |
| `docs/` | architecture, wasm build, output formats, sun position, roadmap, ADRs, open questions |
| `docs/audits/` | dated audits; findings `AUD-nn` mirrored by GitHub issues, closed by the commits that name them |

## Rules

1. **Do not fork Solstice's behaviour.** The engine is upstream code; patches in
   `wasm/patches/` are for portability only (includes, types, arch checks),
   never for algorithms. Anything else goes upstream: a given run must give
   the same results in the web build as in native Solstice, even where
   upstream is wrong (e.g. `-A meeus`, `docs/OPEN_QUESTIONS.md` Q8).
2. **Pin everything.** Every source in `build.sh` is a tag or a commit, the
   emsdk version is fixed. Changing one is an explicit, documented change in
   `docs/WASM_BUILD.md` and `CHANGELOG.md`.
3. **The reference tests decide.** `tests/reference.sh` must pass after any
   change to `wasm/`. A build that links but drifts from the references is broken.
4. **Solstice is a CLI.** The app talks to it only through command line
   arguments, input files and output files, like a user would (ADR 0004). No
   custom C entry points unless an ADR says otherwise.
5. **Parsers are pure** and follow `solstice-output(5)`; document format quirks
   in `docs/solstice-outputs.md` and cover them with a fixture-based test.
6. **No new runtime dependency without an ADR** in `docs/decisions/`.
7. **Cross-origin isolation is mandatory** (SharedArrayBuffer): never load
   cross-origin resources that lack CORP headers.
8. Coordinates are Solstice's: right-handed, **Z up**, azimuth 0° = +X,
   counter-clockwise.
9. Everything is written in **English**: code, comments, UI, docs, commits.
   Text the app writes is **UTF-8** (exports, sidecars, manifests, zip
   names with the UTF-8 flag, PNG `iTXt` chunks); Latin-1 or ASCII only
   where a format requires it (PNG chunk keywords).
10. Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `build:`, `ci:`,
    `chore:`, `refactor:`). Tick the matching box in `docs/ROADMAP.md` when a
    feature lands.

## Definition of done

- `cd web && npm run lint && npm test && npm run build && npm run test:e2e` green.
- If `wasm/` changed: `./wasm/build.sh && ./tests/reference.sh` green, and the
  duplicate symbol check in `build.sh` passes.
- Docs updated (architecture, wasm build notes, output formats, roadmap box,
  open questions, changelog).
- New behaviour → a fixture, an example or an e2e step exercising it.

## Working on this repository (agents)

- **Branches and PRs.** Work on the branch you were given, one PR per
  feature, body from `.github/pull_request_template.md` (What, How to
  check, Checklist). The owner reviews and merges; never merge, never push
  to `main`, never force-push. Main requires PR branches to be up to date:
  merge `main` into the head when it is behind. After a merge, move the
  branch to `origin/main` (a fast-forward when the PR was merged with a
  merge commit) before the next feature.
- **Reviews** come as PR comments by the owner ("Relu par …"): do the
  small asks, answer on the PR, and say which commit addressed what. A
  point marked minor or a nit can wait for the next push.
- **Language.** The owner may write in French: answer in their language;
  everything in the repository stays English (rule 9).
- **Before a feature**, read its `ROADMAP.md` item: several carry decisions
  already taken with the owner (e.g. the flux map PDF report: written by
  the app, no dependency, an ADR first; ADR 0005's amendment on
  solstice-gui). Tick the box in the PR that lands it.
- **Look at what you draw.** For a UI or image change, take a screenshot or
  save the image (`verify` skill) and look at it before opening the PR.

## Skills (`.claude/skills/`)

| Skill | Use when |
| --- | --- |
| `wasm-build` | building, debugging or changing the WebAssembly build, upgrading Solstice or a dependency, adding a patch |
| `solstice-outputs` | touching `parsers.js`, `results.js`, `fluxmap.js` or anything interpreting Solstice output files |
| `verify` | before declaring any change done: which checks to run and how to read failures |
| `add-example` | adding a bundled example project |
| `release` | cutting a version: CHANGELOG section, package version, then the Release workflow |
