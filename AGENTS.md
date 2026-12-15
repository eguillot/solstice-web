# Agent guide — solstice-web

Solstice (Méso-Star, PROMES-CNRS), the Monte Carlo simulator of concentrated
solar plants, compiled to WebAssembly (`wasm/`) and run **in the browser** by
a static web app (`web/`): project editor, runs in Web Workers, results, flux
maps, paths, renderings. This file only points the way; the detail is in the
documents below, read when the task needs them.

## Where to look

| For | Read |
| --- | --- |
| how it fits together, module map | `docs/ARCHITECTURE.md` |
| the wasm build, pinned sources, patches | `docs/WASM_BUILD.md`, skill `wasm-build` |
| Solstice output files and their quirks | `docs/solstice-outputs.md`, skill `solstice-outputs` |
| sun position (SPA, -D, time zones) | `docs/sun-position.md` |
| what is planned, decisions taken with the owner | `docs/ROADMAP.md` (read the item before a feature) |
| why things are as they are | `docs/decisions/` (ADRs), `docs/OPEN_QUESTIONS.md` |
| users' view of a feature | `docs/USER_GUIDE.md` |
| checks before "done" | skill `verify` |
| reviewing someone else's PR for the owner | skill `pr-review` |
| examples, releases | skills `add-example`, `release` |

## Commands

```sh
./wasm/build.sh                 # web/public/solstice/solstice.{mjs,wasm} (a few minutes)
./tests/reference.sh            # upstream reference cases against the wasm build
node wasm/solstice-node.mjs …   # the wasm build as a CLI
cd web && npm install && npm run dev        # http://localhost:5173
npm run lint && npm test && npm run build && npm run test:e2e   # npm run format fixes lint
```

## Rules

1. **Do not fork Solstice's behaviour.** `wasm/patches/` is for portability
   only; the web build gives native Solstice's results, even where upstream
   is wrong (OPEN_QUESTIONS Q8).
2. **Pin everything** in `build.sh` (tags, commits, emsdk); a change is
   documented in `docs/WASM_BUILD.md` and `CHANGELOG.md`.
3. **The reference tests decide**: `tests/reference.sh` after any `wasm/` change.
4. **Solstice is a CLI**: arguments, input and output files only (ADR 0004);
   no custom C entry point (e.g. an exported function) without an ADR.
5. **Parsers are pure** and follow `solstice-output(5)`; quirks documented
   in `docs/solstice-outputs.md` and covered by a fixture-based test.
6. **No new runtime dependency without an ADR** in `docs/decisions/`.
7. **Cross-origin isolation is mandatory**: no cross-origin resource
   without CORP headers.
8. Solstice's coordinates: right-handed, **Z up**, azimuth 0° = +X, CCW.
9. **English** in code, UI, docs and commits; text the app writes is
   **UTF-8** (zip names with the UTF-8 flag, PNG `iTXt`); ASCII or Latin-1
   only where a format requires it (PNG chunk keywords).
10. Conventional Commits; tick the `docs/ROADMAP.md` box when a feature lands.

## Definition of done

- `cd web && npm run lint && npm test && npm run build && npm run test:e2e` green;
  `wasm/` changed → `./wasm/build.sh` (its duplicate symbol check must
  pass: a build can link with a duplicate) and `./tests/reference.sh` green.
- Docs in step: ARCHITECTURE (and its module map), WASM_BUILD, ROADMAP box,
  CHANGELOG *Unreleased*, USER_GUIDE, OPEN_QUESTIONS, an ADR for a
  structural choice.
- New behaviour → a fixture, an example or an e2e step; for a UI or image
  change, look at a screenshot or the exported image (skill `verify`).

## Working here

- **One branch and one PR per feature or topic** (docs apart from code).
  Write the body from `.github/pull_request_template.md`. The owner
  reviews and merges: never merge, never push to `main`, never
  force-push. If a PR branch is behind, merge `main` into it; after a
  merge, restart the branch from `origin/main`. A stacked PR names its
  base and the merge order.
- **"go <topic>"** (or "go" alone) asks for the next feature:
  - take the matching item in `docs/ROADMAP.md`, or else the next
    unticked one in the audit's order (AUD-08); read the item first;
  - start a new branch from an up-to-date `main`;
  - follow the *Definition of done* and the skill `verify`;
  - check UI and image changes on a screenshot, not only in tests;
  - open the PR from the template, and report to the owner in their
    language.
- **"PrN", "check", "revérifie" depend on whose PR it is.**
  - On a PR you opened or are the author of, they mean: handle its
    review.
  - On anyone else's PR, they mean: review it (skill `pr-review`).
- **The owner's review.** It is a PR comment from the owner's account,
  signed "🤖 Analysis and text: Claude. Reviewed by @eguillot.". To
  answer it:
  - do the small asks;
  - turn each example the review quotes into a test;
  - answer each numbered point on the PR, naming the commit;
  - once every point is answered, ask the owner to check again.
- **Optional points.** A nit or a point marked "(optional)" never starts
  a push on its own; it goes with the next push. If it waits for another
  PR, add it to *Carried over* in `docs/ROADMAP.md`, naming the source PR
  and the file. Before you touch a file, read that section, and remove
  an entry once it lands.
- **Language.** The owner may write in French: answer them in their
  language. The repository stays in English.
- Root docs are not formatted by the lint (`web/` only): never run
  Prettier on them; wrap lines by hand near 76 columns.
