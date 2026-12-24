---
name: wasm-build
description: Build, debug or change the WebAssembly build of Solstice (wasm/build.sh) — upgrading Solstice, a Star-Engine library, Embree or Emscripten, adding or updating a portability patch, fixing link errors, symbol clashes or threading issues.
---

# Working on the WebAssembly build

Read `docs/WASM_BUILD.md` first; it is the reference for every step below.

## Build

```sh
./wasm/build.sh            # incremental; EMSDK=/path/to/emsdk to reuse an install
```

Outputs `web/public/solstice/solstice.{mjs,wasm}`. Work tree: `wasm/.work/`
(`src/<dir>` sources + build, `prefix/` install, `emsdk/`).
Force a rebuild of one library: delete `wasm/.work/src/<dir>`.

## Upgrade a component

1. Edit its `fetch` line in `build.sh` (the **full** commit hash; the
   tag it comes from, if any, as the last field: `build.sh` refuses a tag
   alone).
2. Build. If its patch fails to apply: fix the tree in `wasm/.work/src/<dir>`
   by hand, then `git -C wasm/.work/src/<dir> diff > wasm/patches/<dir>.patch`.
3. New `pkg-config` names or flags: adapt the `mkmeso` call or the link line.
4. Run the `verify` skill (reference tests + e2e).
5. Output format changed? Run the `solstice-outputs` skill.
6. Update the table in `docs/WASM_BUILD.md`, `CHANGELOG.md`. The app
   reads the versions it shows from the sources.

## Add a portability patch

Only for portability (includes, types, architecture checks, build flags).
Never change algorithms or outputs: those go upstream. Name it
`wasm/patches/<dir>.patch` (applied automatically after fetch), document it in
the *Patches* table of `docs/WASM_BUILD.md`, and add an entry in
`docs/OPEN_QUESTIONS.md` Q1 if it should be upstreamed.

## Common failures

| Symptom | Cause / fix |
| --- | --- |
| `unknown file type: x.o` at `wasm-ld -r` | stale native objects: `make clean` in that tree, or delete it |
| `unsupported option '-m…' for target wasm32` | native-only flag: override it (e.g. Embree `FLAGS_SSE2`) |
| `no member named … in namespace 'std'` | missing include with recent libc++: patch the header |
| `Symbols defined in several libraries` | symbol clash: add `-D<sym>=<lib>_<sym>__` to that library's `mkmeso` call, record it in WASM_BUILD.md |
| `function signature mismatch` warning | same as above, the duplicate check missed a weak/local case: investigate |
| `undefined symbol` for a Star lib | missing in a `.pc` file: add `-l<lib>` to the link line (see `-lscem`) |
| `inline` errors in `omp.h` | C89 code: compile with `-Dinline=__inline` |
| no speed-up with threads | check `-sMALLOC=mimalloc`; compare `-t 1` and `-t 4` with `node wasm/solstice-node.mjs` |
| hang in the browser at start | thread pool exhausted with a blocked main: keep `-sPROXY_TO_PTHREAD` |

## Emscripten upgrade

Change `EMSDK_COMMIT` and `EMSDK_VERSION` in `build.sh`; the CI takes the
toolchain from there. Emscripten ≥ 7 is required (libomp).
