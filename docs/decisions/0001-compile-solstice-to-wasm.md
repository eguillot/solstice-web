# 0001 — Compile the real Solstice to WebAssembly

- Status: accepted
- Date: 2026-12-06

## Context

We want to run Solstice simulations in a browser without a compute server.
Options:

1. a server running the native binary behind an API;
2. a JavaScript/WebGPU rewrite of the solver;
3. compiling the existing C code and its dependencies to WebAssembly.

Option 1 needs hosting, scaling and data upload. Option 2 duplicates years of
validated physics and would drift from upstream. Embree, the hardest
dependency, has upstream Emscripten support since 4.x, and projects such as
`embree-wasm` showed it works.

## Decision

Compile Solstice, unchanged, and its whole dependency chain (the same
revisions as the native release build) with Emscripten into one static
module. Patches are limited to portability. Validate with the upstream
reference cases.

## Consequences

- Results are those of Solstice; upgrades are a revision bump.
- The app is static and works offline once loaded; user data never leaves the
  machine.
- We depend on Emscripten's support of pthreads, OpenMP and SIMD, and on
  browsers' cross-origin isolation (ADR 0003).
- Performance is below native (no AVX, wasm overhead) but sufficient for
  interactive use (10⁶ realisations in a few seconds).
