# Roadmap

Tick a box when the feature lands (with tests and docs).

The [2026-12-07 audit](audits/2026-12-07-audit.md) proposes an order for the open
items (AUD-08) and adds robustness work to do first in M2: project
persistence (AUD-01), release and provenance (AUD-03), splitting `main.js`
(AUD-04), adaptive invocations (AUD-02).

## M0 — Solstice runs in the browser ✅

- [x] Reproducible Emscripten build of Solstice 0.11 and its dependency chain
      (`wasm/build.sh`, pinned revisions, portability patches)
- [x] Embree 4.4 on WebAssembly SIMD128
- [x] Multi-threading: OpenMP (libomp port) + Embree tasking, mimalloc
- [x] Duplicate symbol check in the build
- [x] Node.js CLI wrapper (`wasm/solstice-node.mjs`)
- [x] Upstream reference cases pass (`tests/reference.sh`, 9/9)

## M1 — Usable web application ✅

- [x] Project with scene, receivers and auxiliary files (text and binary),
      import/download, persisted in localStorage
- [x] Simulation with several sun directions and free extra options
- [x] Results tables (global, receivers, primaries, receiver × primary),
      energy balance, CSV and raw export
- [x] 3D view: geometry, sun direction, receiver flux maps, radiative paths
- [x] Image rendering (draft / path tracing), camera from the 3D view
- [x] Cancel a running computation
- [x] Bundled examples (tower plant, heliostat field + STL, beam down)
- [x] Static deployment with cross-origin isolation service worker
- [x] Parser unit tests, Playwright smoke test, CI + GitHub Pages

## M2 — Comfort

- [x] Hide one of the two areas (editor, or 3D view and results) to focus on
      the other: layout switch in the top bar, remembered in the browser
- [x] Fold the legend and controls over the 3D view
- [x] UI usable on phones and tablets (checked with touch emulation in
      Chromium): one area at a time on compact screens, finger-sized controls,
      16 px fields (no zoom on focus in Safari iOS), safe areas, touch 3D view
      (one finger turns, two fingers zoom and pan, double tap fits), legend
      folded by default on phones
- [ ] Checked on a real iPhone and iPad (Safari iOS): file import, downloads,
      share link, and the 4 GB shared WebAssembly memory (Q9); added to the
      home screen (standalone), the top bar also needs the top safe area
- [x] YAML editor with syntax highlighting, line numbers and error locations
      (CodeMirror 6, ADR 0009)
- [x] Map `solstice` error messages to editor lines
- [x] Download/upload the whole project as a zip (ADR 0010, no dependency)
- [x] Progress indication during long runs: sun positions done out of the
      total, elapsed time, time left (Solstice prints nothing within one
      computation, so no realisations done / total)
- [x] Sun position from a location and UTC times in the UI, computed by
      Solstice (`-L`, `-T`, `-A psa|meeus`, Star-CEM, ≈ 0.01°); night times
      flagged ([sun-position.md](sun-position.md))
- [x] High accuracy ephemeris in JavaScript: NREL SPA (Reda & Andreas,
      ±0.0003°), validated on the published test case and against pvlib,
      passing `-D` to Solstice; checked against JPL Horizons, as is `psa`
      (0.007°); `meeus` sidereal time bug found (Q8, to report upstream)
- [x] Local times: time zone offset (or IANA zone) next to UTC, and a solar
      noon helper, for the *Location & time* sun mode
- [ ] SG2 (Blanc & Wald, Mines Paris / Sophia Antipolis) as a second ephemeris,
      faster over long time series
- [ ] Per-primary contribution coloured in the 3D view (efficiency, cosine…)
- [x] Save receiver flux maps as PNG (colormap + legend, scale in W/m²) and
      CSV (one row per triangle: centroid x, y, z, area, estimate, std. error)
- [ ] Interactive 2D flux map view with profile cuts; unwrapped view of curved
      receivers (cylinders)
- [ ] Simulation over a day / a year (series of sun directions) with charts
- [x] Share a project through a URL (compressed in the fragment, ADR 0007)

## M3 — Integration

- [ ] Use solstice-gui's scene editor (eguillot/solstice-gui) with this engine
- [ ] Packaged as an npm module (`createSolstice` + parsers) for other apps
- [ ] Offline support (service worker cache, installable PWA)

## M4 — Engine

- [ ] Memory64 build for scenes above 4 GB
- [ ] Relaxed SIMD / wider SIMD paths in Embree when browsers support them
- [ ] Track upstream Solstice releases (`|Méso|Star>` 2026 Ademe effort)
- [ ] Upstream the portability patches (Random123, Star-SP, Embree includes)

## M5 — Beyond the browser (long term)

Each item changes the architecture of a static, browser-only app: each needs
an ADR before any work starts.

- [ ] Run Solstice on a server as well as in the browser: native `solstice`
      on the same machine (local helper), on another machine, or on a pool of
      machines sharing the realisations; same command line, input and output
      files as the wasm build (ADR 0004), chosen per run in the UI. ADR:
      backend or local helper, transport of input and output files, the same
      versioned Solstice build on both sides for repeatability
- [ ] Scripting API: a third-party script drives the interface, or uses it
      to show its own work. For instance: aim or stow given heliostats, change
      the size, position or orientation of receivers and of masks (shutters
      that control the solar power on a receiver), run, and read the results
      and flux maps back. ADR: the API surface, `postMessage` origin checks or
      a local-only channel, what a script may change
