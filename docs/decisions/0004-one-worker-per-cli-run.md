# 0004 — Drive Solstice as a CLI, one Web Worker per invocation

- Status: accepted
- Date: 2026-12-06

## Context

Solstice is a command line program with global state, `exit()` paths and an
Emscripten runtime that tears down when `main()` returns. Exposing internal C
functions to JS would require maintaining bindings against a moving upstream.

## Decision

The app builds `argv`, writes input files to MEMFS, runs `main()` in a fresh
module instance inside a dedicated Worker, and reads the output files. Every
feature (geometry, simulation, paths, rendering) is a different command line.
Cancel = `worker.terminate()`.

## Consequences

- No bindings to maintain; anything the CLI can do, the app can do (extra
  options field).
- The same module runs under Node.js for tests (`wasm/solstice-node.mjs`).
- Each run pays the instantiation cost (~50 ms, wasm compiled once and cached
  by the browser) and re-parses the scene; acceptable for interactive use.
- Results come as text and need parsers (`docs/solstice-outputs.md`).
