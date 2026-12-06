# Changelog

All notable changes to this project. Format:
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[SemVer](https://semver.org/).

## [Unreleased]

### Added

- Save receiver flux maps as PNG (map seen from the front side, colour bar in
  W/m², size and orientation) or CSV (one row per triangle: centroid, area,
  estimate, standard error), from the 3D view.
- The viewer explains how to get a flux map when a simulation produced none.

### Changed

- Beam-down example: the receptor plane is meshed (50 slices) and the
  receivers file requests its absorbed flux map, so the example shows a map;
  the global results are unchanged from the upstream reference.

## [0.1.0] — 2026-12-06

### Added

- WebAssembly build of Solstice 0.11 (jdpipe fork `f5ee7a7`) and its
  dependency chain with Emscripten 7.0.3: Embree 4.4 on SIMD128, OpenMP via
  libomp, mimalloc, duplicate symbol check (`wasm/build.sh`).
- Portability patches for Random123, Star-SP, Embree and Clipper2.
- Node.js CLI wrapper `wasm/solstice-node.mjs`.
- `tests/reference.sh`: the 9 upstream reference cases pass.
- Web application: project editing, multi-threaded simulations, results
  tables with CSV export, 3D view with flux maps and radiative paths, image
  rendering, three examples.
- Cross-origin isolation service worker for static hosting.
- Parser unit tests, Playwright smoke test, GitHub Actions build and Pages
  deployment.
- Documentation: architecture, WebAssembly build, output formats, roadmap,
  open questions, ADRs, agent guide and skills.
