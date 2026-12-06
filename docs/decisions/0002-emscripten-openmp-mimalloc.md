# 0002 — Emscripten ≥ 7 with libomp and mimalloc for multi-threading

- Status: accepted
- Date: 2026-12-06

## Context

Solstice-Solver parallelises its Monte Carlo loops with OpenMP. Emscripten
historically had no OpenMP runtime, which left two options: a stub `omp.h`
(single thread) or rewriting the parallel loops with pthreads. Embree is
compiled with `-pthread` anyway under Emscripten.

Emscripten 7 ships a port of LLVM's libomp. A first multi-threaded build
showed no speed-up (slower with 4 threads than 1): every thread contended on
dlmalloc's global lock.

## Decision

- Pin emsdk 7.0.3; compile everything with `-pthread`, Solstice and
  Solstice-Solver with `-fopenmp`.
- Link with `-sMALLOC=mimalloc` (×2.3 on 4 threads measured on test07).
- Link with `-sPROXY_TO_PTHREAD` so the hosting worker never blocks while
  threads are spawned.

## Consequences

- Real multi-threading in the browser, scaling with cores.
- Requires SharedArrayBuffer, hence cross-origin isolation (ADR 0003).
- Older Emscripten versions cannot build the project.
