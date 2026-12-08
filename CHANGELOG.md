# Changelog

All notable changes to this project. Format:
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[SemVer](https://semver.org/).

## [Unreleased]

### Added

- Example *Parabolic troughs MICROSOL-R*: the first tutorial of the LABEX
  SOLSTICE Solstice page (PROMES-CNRS, © CNRS 2017, GPL v3+): three
  parabolic-trough modules with glass envelopes and CAD pylons and supports
  (STL), and the flux maps of their absorber tubes.
- Credits and references: Solstice is developed by |Méso|Star> with
  PROMES-CNRS (UPR 8521), initially funded by the LABEX SOLSTICE; README
  section with the official documentation, the LABEX tutorials and the
  articles to cite. The *Solstice* and *Documentation* links of the top bar
  go to |Méso|Star>'s Solstice page and manual pages.

## [0.2.0] — 2026-12-07

### Added

- Progress of a simulation or rendering in the status bar: sun positions done
  out of the total, elapsed time and time left. Solstice prints nothing
  within one computation, so they now split the sun positions into at most
  32 invocations of consecutive positions (byte for byte the same output; a
  single one with `-G` in Options). In Options, `-o` is refused (the app
  names the output files it reads back), and so are sun options (`-D`, `-L`,
  `-T`, `-A`), which only warned before: set them with the Sun selector.

- *Save .zip* downloads the whole project as a zip file: its files at their
  paths and `solstice-web-project.json` (scene and receivers roles, active
  file, run options). *Import* of a zip opens it as the project; a zipped
  folder of Solstice files without that manifest opens too, with guessed
  roles (ADR 0010; no new dependency).

- Editor: CodeMirror 6 (ADR 0009) instead of a plain text area, with YAML
  highlighting, line numbers, search (Ctrl/Cmd+F) and per-file undo. YAML
  syntax problems (including tabs in indentation) are underlined while
  typing, as warnings. The errors Solstice reports
  (`file:line:column: message`) are marked on their line until the file is
  edited; when a run fails on one, its file opens at that line and the status
  shows it.

- Phones and tablets: on compact screens (phones, landscape included) one
  area at a time, *Both* showing the 3D view and results while the choice is
  kept for larger screens; finger-sized controls and 16 px fields on touch
  screens (Safari iOS does not zoom in on focus); notch safe areas and the
  visible height of mobile browsers; the legend folded by default on phones;
  a double tap fits the 3D view (taps only, not the end of a drag). Memory
  errors are explained: memory refused at start (likely a phone or tablet,
  Q9) or exhausted during the run.
- *Time zone* for the times of *Location & time*: UTC, a fixed offset or an
  IANA zone (daylight saving rules from the browser); Solstice and the SPA get
  UTC, the results show the local time first. A *Solar noon* button fills in
  the solar noon of each date (within 1 s of pvlib). With an IANA zone, the
  UTC times are saved with the project and share links and used when it is
  reopened, even if this browser's time zone rules would give others (with a
  warning), until *Times* or *Time zone* is edited.
- Layout switch in the top bar: *Editor*, *Both* or *3D & results*, to focus
  on one area; remembered in the browser.
- The legend and controls over the 3D view fold down to a *Legend* button,
  to see the whole scene; remembered in the browser. *Fit view* stays next to
  it; a double-click on the view fits it too.
- In the *Editor* layout, a new status puts a dot on the *3D & results*
  button (green, orange for a warning, red for an error), since the status bar
  is hidden. Status levels are explicit, not guessed from the text.
- Sun positions from a location and UTC times (*Sun: Location & time*): the
  app passes `-A psa|meeus -L lat,lon -T …` to Solstice, labels each block with
  its time, elevation and azimuth from north, and flags night times
  ([docs/sun-position.md](docs/sun-position.md)). Impossible dates and times
  are refused; sun options left in *Options* trigger a warning.
- NREL Solar Position Algorithm in the app (`spa`, the new default of
  *Location & time*): sun positions computed in JavaScript (±0.0003°, with
  refraction and an optional ΔUT1) and passed to Solstice as `-D`; night times
  are left out of the run. Validated on the published test case and against
  pvlib on 440 cases, and against JPL Horizons on 132 cases (within 0.0006°,
  `web/tests/make-horizons-fixture.mjs`).
- *Refraction* selector for `spa`: apparent sun (default) or geometric sun,
  shown in the results; ADR 0008 records why the app computes sun positions.
- `THIRD_PARTY_NOTICES.txt`, served with the app: pvlib's BSD-3 notice for the
  SPA tables.
- `tests/sun-position.mjs`, run by `tests/reference.sh`: Solstice's `-A psa`
  positions against JPL Horizons, and the known offset of `-A meeus`
  (Star-CEM 0.1 sidereal time bug, 0.3–0.7°, labelled *inaccurate* in the UI,
  [OPEN_QUESTIONS Q8](docs/OPEN_QUESTIONS.md)), so that an upstream fix shows
  up.
- `web/tests/make-fixtures.sh` regenerates the parser fixtures (one thread,
  reproducible).
- Share a project through a link: *Share* copies a URL whose fragment holds
  the compressed project (files and run options); opening it restores the
  project (ADR 0007).
- Save receiver flux maps as PNG or CSV from the 3D view. The PNG holds every
  receiver map in one image, on the 3D view's colour scale, each seen from the
  side of the selected field, with a colour bar in W/m², size, orientation and
  a warning for curved receivers. The CSV has one row per triangle: centroid,
  area, estimate, standard error.
- The viewer explains how to get a flux map when a simulation produced none.

### Changed

- The 3D view is not rendered while hidden (*Editor* layout, other result
  tab), to save battery.
- On phones (≤ 600 px) the top bar wraps and the layout switch takes a full
  line, instead of overflowing.
- Sun directions are validated before running; `.5` and `90.` stay accepted,
  as Solstice reads them.
- Beam-down example: the receptor plane is meshed (50 slices) and the
  receivers file requests its absorbed flux map, so the example shows a map;
  the global results are unchanged from the upstream reference.

### Fixed

- Opening a share link in a tab with a project kept that project's run
  options where the link had empty ones (e.g. *Options*): every option is now
  reset to its default first.

- *Fit view* and the double-click no longer keep turning after a flick of
  the view (inertia of the damped controls).

- Outputs of runs with `-L`/`-T` (block header `#--- Sun location and time`)
  were not parsed: such runs showed no result.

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

[Unreleased]: https://github.com/eguillot/solstice-web/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/eguillot/solstice-web/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/eguillot/solstice-web/releases/tag/v0.1.0
