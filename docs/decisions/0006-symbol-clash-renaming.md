# 0006 — Rename clashing internal symbols at compile time, check in the build

- Status: accepted
- Date: 2026-12-06

## Context

The native Star-Engine static libraries merge their objects with `ld -r` and
hide internal symbols with `objcopy --localize-hidden`. `llvm-objcopy` does
not support this on WebAssembly objects. Internal functions with the same
name in two libraries then collide when everything is linked into one module:
wasm-ld resolves both to one definition, with at best a signature mismatch
warning (found with `mesh_create` in Star-3D and Star-3DUT).

## Decision

- Rename the clashing symbols with `-D<name>=<lib>_<name>__` when compiling
  the library concerned (`mesh_create`, `log_error`, `log_warning`).
- After building, list the global symbols defined by every archive and fail
  the build if one is defined twice.

## Consequences

- No source patch for these clashes; the list lives in `build.sh`.
- A dependency upgrade that introduces a clash fails loudly instead of
  producing a subtly wrong binary.
