# Changelog

All notable changes to this project. Format:
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[SemVer](https://semver.org/).

## [Unreleased]

### Added

- 3D view: a **Fly** mode, the default, to move through the scene with the
  mouse, the keys or the fingers, e.g. between the concentrator and the
  focus building of Odeillo; **Orbit** keeps the former view around a point.
- 3D view: **Fly + joystick**, a stick to move and buttons to go up and down,
  chosen at first on a touch screen, as in the scene editor.
- 3D view: named viewpoints, kept with the project in `viewpoints.json`
  (saved in the browser, in the `.zip` and in share links). The Odeillo
  example comes with three, the front of its focus building included.
- Three examples of solstice-gui: a small **solar furnace of NREL** (from
  Tonatiuh), a **field of 1,971 pentagonal heliostats** (benchmark of
  Tonatiuh++) and an ideal **parabolic dish**, whose power is known.
- An **i** button next to *Examples…*: what each example is, what is simplified,
  things to try, and its origin, with links.
- 3D view: a button to hide everything else, for phones first; the same
  button, or Esc, brings it back.
- Nine examples rebuilt from published figures, with one object for each real
  mirror, so that one can be tilted, moved or removed. The header of each file
  says what is published, fitted or assumed:
  - solar furnaces: **PSA SF60** (632 mirrors), **PSI** (334) and one **like the
    DLR's** (191);
  - solar towers **like PS10, PS20, Noor III and Dunhuang**: 624 to 11,935
    heliostats, up to 417,725 mirrors, in layouts that are not the real ones;
  - parabolic troughs **like Andasol 1**: 624 collectors, 209,664 mirrors, in a
    layout that is not the real one;
  - linear Fresnel: **eLLO**, 170 modules on their slope, 24,140 mirrors.
- Example of small **parabolic troughs on a roof**, for industrial heat: 2 rows
  of 2 modules of 1 x 2.5 m (10 m²), on wheels that shade them. Its
  optics are assumed: it is not the model of a product.
- Example of the **linear Fresnel collector of the Cyprus Institute**, on a roof:
  288 mirrors in 18 rows, a tube and its secondary concentrator.
- Example of **beam-down optics like the Weizmann Institute's**: 64 heliostats, a
  hyperbolic mirror of 834 small mirrors on the tower, and a CPC near the ground.
- A waiting wheel when opening a project or an example, or its geometry, takes
  more than 1 second.

### Changed

- The list of examples is at the top of the page, in every layout, and no longer
  in the **Editor** only.
- Without WebGL 2, the app starts: a note takes the place of the 3D view, in
  the scene editor too, and the rest works. Another failure at the start is
  said in the status bar, instead of *Ready.*
- Dunhuang example: a table of the memory a run needs, by threads and
  realisations, in *About the examples* and the user guide.
- An error is shown in a window over the page, in every layout, with a button to
  the *Log* when Solstice ran. It stays in the status bar, now in red. When the
  project saved in the browser is already in error as the page opens, only the
  status bar says so.
- The status bar is shown in every layout: in the editors, the result of *Share*
  or *Import* and the progress of a run are in sight (AUD-28). It replaces the
  dot on the **3D & results** button.
- Keyboard: after a run, **Stop** or an error window, the focus is back on
  **Simulate**; **Import** is reached with Tab, and the arrow keys change the
  tab of the results (AUD-27).
- Screen readers: the status is announced, and the tabs of the results say
  which one is selected (AUD-27).
- A run that fails without an error located in a file says why in the status
  bar, in Solstice's words (e.g. a missing STL file), not only *see the log*.
  When the memory was full, as large fields with many threads can do, it says
  so and what to lower. A sun direction Solstice would refuse is refused
  before the run (AUD-25).
- *Log*: the memory used by each run.
- The version of the app shows at every screen width, phones included; a
  click opens a window with every version, to copy into a bug report.
- 3D view: *Fit view* is now a *home* icon.
- *Example*: the names follow one order, that of solstice-gui: kind of plant,
  name, size, number of mirrors.
- *Scene editor*: solstice-gui 0.6.0. Its 3D view has the same **Fly** mode,
  the default, with a joystick on touch screens, and a *Home view* button; large
  scenes (Odeillo) turn more smoothly. The editor, with the edits, stays when
  its 3D view or its *YAML* tab cannot be loaded.
- 3D view: the objects of a plant are drawn together, by material (Odeillo:
  7 draws instead of 20,576). Large plants turn more smoothly.

### Fixed

- Phones: the numeric keypad for **Threads**, **Paths** and **Samples/pixel**.
- Results, primaries table: a receiver with two sides had one column, of its
  front side only, without saying so. Each side has its own, *front* and
  *back*. **To the receivers** chooses the absorbed or the incoming flux, the
  only one a transparent target has (Odeillo, Thémis). The **CSV** has what
  each side gets from each primary, in new rows `receiver_x_primary` and a new
  last column `primary` (AUD-26).
- Phones: the settings of a run could hardly be reached once the 3D view
  filled the screen, as it takes every touch. They now fold under a bar with
  *Settings*, *Simulate* and *Stop*, always in sight; a run folds them again.
  A refused setting shows them again. *Solar noon* is no longer covered by the
  next field.
  In landscape, the top bar and the tabs take less room.

## [0.3.0] — 2026-12-26

A scene editor in the app, a flux map reader with regions of interest and
standard errors, results that carry their provenance, safer runs and saved
projects, and five new examples, among them two installations of PROMES-CNRS,
the solar furnace of Odeillo and the Thémis tower.

### Added

- *Guide*, in the top bar, opens the user guide. The link to Solstice's
  manual pages is now called *Solstice manual* instead of *Documentation*.
  New screenshots in the guide, one of them of the scene editor (AUD-32).
- *Scene editor*, a new layout in the top bar (solstice-gui 0.5.0, ADR 0012):
  the scene file edited as a tree, forms and a 3D view, comments and
  formatting kept, saved with the project. Loaded when first opened. Pivots
  are turned for the sun direction of the run form when it holds a single one,
  and a direction set there goes to the form. The scene is checked against
  the Solstice format as it is edited. After a run that fails on the
  scene file, Solstice's errors are listed there, the node of the first one
  selected. Large scenes stay fluid: only the lines of the tree in view are
  drawn, and the scene follows the typing after a short pause.
- *Results* tab: the flux maps come first, before the primaries table. Each
  map has a card with a thumbnail of the plant framed on the receiver
  (a click shows it in the 3D view), the map in 2D on the 3D view's colour
  scale, its area, power with its standard error (from the correlated
  triangle estimates, OPEN_QUESTIONS Q10), mean, minimum and maximum flux
  density, and a selector of the quantity shown.
- Flux map reader: a click on a map card's 2D map opens it full size, with
  the colour palette (inferno, viridis, cividis, greys; also used by the 3D
  view, the cards and the PNG, and remembered), the display range (common
  to all maps, this map's, or min and max typed), and the value under the
  pointer: estimate ± standard error, triangle, position in the scene.
  Planar receivers are shown as they are, cylinders unwrapped (arc length ×
  height, from outside for the front side, caps as discs), other shapes
  projected on their mean plane; a long thin receiver has its short side
  stretched, which the reader says. A closed tube is cut at a fixed angle,
  or opposite the flux when it clearly comes from one side (snapped to
  45°), and the reader says where. The PNG export lays out cylinders the
  same way. Which side Solstice calls front, for planes and cylinders, is
  covered by a new fixture (OPEN_QUESTIONS Q11 for other shapes).
- Flux map reader, view: the receiver and the map (front or back, incoming
  or absorbed) are picked in its header; the map turns by quarter turns,
  mirrors left-right and top-bottom, zooms and pans (mouse wheel, drag,
  pinch, arrow keys and + −), rendered sharp at every zoom; an orientation
  marker shows the scene axes as seen in the view.
- Flux map reader, axes marker: besides the scene's axes, the local axes of
  the receiver's shape, of its entity, or of any parent up to the scene,
  read from the scene file and composed as Solstice does (checked against
  the geometry it dumps). Entities turned by a pivot are listed but not
  offered: their orientation depends on the sun position.
- Flux map reader, region of interest: a rectangle or an ellipse dragged
  on the map (it follows turns, mirrors and zoom; kept per receiver and
  side) gives its area on the receiver, its power with a standard error
  (OPEN_QUESTIONS Q10), and its mean, minimum and maximum flux density;
  triangles cut by its edge count by the part inside.
- Flux map PNG: rulers in metres below and left of each map (the reader's
  "in the view" coordinates), a long receiver's stretch stated. **PNG** in
  the reader saves the map shown: turned and mirrored as in the reader, on
  its colour range, with the region of interest drawn and its totals in
  the captions.
- *Flux unit* in the top bar: flux densities in W/m² or in suns (1 sun =
  1000 W/m²) in the legend, the flux map cards, the reader and the PNG;
  remembered. The CSV exports stay in W/m².
- User guide for laboratory users (AUD-10, `docs/USER_GUIDE.md`): open a
  project, run, read the results, render, export, keep and share, with
  screenshots; the browsers checked and expected to work, the hardware;
  what leaves the browser (nothing about a project); how to cite.
  `SECURITY.md`: how to report a problem, and the scope.
- Example *Parabolic troughs MICROSOL-R*: the first tutorial of the LABEX
  SOLSTICE Solstice page (PROMES-CNRS, © CNRS 2017, GPL v3+): three
  parabolic-trough modules with glass envelopes and CAD pylons and supports
  (STL), and the flux maps of their absorber tubes.
- Examples *Linear Fresnel with secondary concentrators* and *Solar tower*:
  the two other LABEX SOLSTICE tutorials (© CNRS 2018, GPL v3+), generated by
  their C programs. Four Fresnel modules with glass-enveloped absorber tubes
  and CAD dampers (STL); 393 parabolic heliostats in a phyllotaxis layout
  around a cylindrical receiver.
- Example: the 1 MW solar furnace of Odeillo (PROMES-CNRS), with its 63
  heliostats and its concentrator, 20,666 mirrors in all, and the doors that
  set its power. The concentrator has a slope error of 2 mrad, fitted on the
  highest flux of the real furnace, about 10 MW/m². A transparent square of
  1.5 m × 1.5 m at the focus is the target for the flux map.
- Example: the Thémis solar tower, with the 107 heliostats used by
  PROMES-CNRS, of 9 modules and 52 mirrors each. Two transparent targets for
  the flux maps: the main focal point (4 m × 4 m) and Mini-Pégase
  (1.5 m × 1.5 m), at which no heliostat aims at first. Both scenes come from
  solstice-gui, rebuilt from published plans.
- Credits and references: Solstice is developed by |Méso|Star> with
  PROMES-CNRS (UPR 8521), initially funded by the LABEX SOLSTICE; README
  section with the official documentation, the LABEX tutorials and the
  articles to cite. The *Solstice* and *Solstice manual* links of the top
  bar go to |Méso|Star>'s Solstice page and manual pages.
- Provenance of the build and of every result (AUD-03). The top bar shows
  the version and commit of the app and the Solstice version
  (`solstice-web 0.2.0+11 (b103f23) · Solstice 0.11.0`, details on hover).
  CSV exports start with `# ` lines giving the build (version, commit,
  Solstice commit, emsdk), the date, the thread count and every command
  line of the run, and, with the *Input checksums* option (off by default),
  the SHA-256 and import date of every project file; PNG exports carry the
  same in UTF-8 `iTXt` chunks; the raw output
  stays Solstice's, with a *Provenance* sidecar; the project zip manifest
  records the build that saved it (`savedWith`).
- `CITATION.cff`: *Cite this repository* on GitHub, with Solstice and its
  validation article as references.

### Changed

- *Realisations* shows thousands separators (narrow spaces, `1 000 000`)
  and is wide enough for 1 000 000 000; typed with or without separators
  (spaces, apostrophes, underscores). Anything else is refused with a
  message instead of silently running the default, as is a count above
  4 294 967 295, the most the web build of Solstice takes (`-n` is a
  32-bit `unsigned long` in wasm32). Projects, share links and zips keep
  the plain number.
- Faster CI: the reference tests (WebAssembly build against the Solstice
  references) and the web application (lint, unit tests, build, end-to-end
  test) run as two jobs side by side; the sun position check runs its 22
  invocations in parallel; the build tools are installed only when the
  `wasm/.work` cache misses, and the Playwright browser is cached. Every
  job has a `timeout-minutes` (45 for the build jobs, 10 otherwise) instead
  of GitHub's 6 hours.
- CI checks the shell scripts with `shellcheck`, and `npm run lint` covers
  the Node.js scripts outside `web/` (AUD-06). Dependabot proposes weekly,
  grouped updates of the GitHub Actions and the npm packages.
- Building from source: `engines` and the README state the Node.js versions
  that Vite 8 and ESLint 10 need, 20.19+, 22.13+ or ≥ 24 (they said ≥ 20).
- Every source of the WebAssembly build is pinned by its full commit id
  instead of a tag, and the emsdk repository by commit (AUD-05); the build
  refuses a tag or a short id. The revisions are the ones built so far
  (each tag checked against its commit), so the module is unchanged. The
  build writes them to `SOURCES` next to `solstice.wasm`, and the emcc
  version actually used to `EMSDK_VERSION` (with an external `EMSDK`,
  `SOURCES` says `emsdk external <version>`). The CI now gets the toolchain
  from `build.sh` too, instead of a separate emsdk action, and its GitHub
  Actions are pinned by commit. The README and
  `WASM_BUILD.md` say that the engine is the jdpipe line of Solstice 0.11.
- Runs over several sun positions group them adaptively (AUD-02): the first
  position runs alone, then each invocation gets the positions that fit in
  about 2 s at the measured time per position (32 invocations at most, as
  before). Every invocation costs about 0.2 s, so short positions no longer
  pay it 32 times: 32 positions of 10⁴ realisations take about 3 s instead of
  10–16 s. Results are unchanged, byte for byte. The status shows which sun
  positions an invocation computes.

### Fixed

- *Results* and *Image rendering* name the scene and the time of their run,
  and say when the project or the run options have changed since. Opening
  another project clears them, and the 3D view: they used to show the
  previous plant beside the new project (AUD-23).
- A run works on the project as it was when it started: an edit during a
  run over several sun positions used to change the scene of the next ones,
  without a warning (AUD-16). Same for the rendering and the checksums.
- *Stop* always stops the run in progress. Opening another project ends it;
  it used to go on, out of reach of *Stop* (AUD-17).
- Choosing an example asks before it replaces a project whose files were
  changed, as *New* and *Import* do; an untouched example is replaced
  without a question (AUD-22).
- An edit made less than half a second before a reload, or before the page is
  closed, is saved.
- A text file that is not in UTF-8 is said above the editor and the scene
  editor, before an edit replaces the characters they cannot show. A UTF-8
  byte order mark is kept.
- Imported files follow the rules of new files: a file named like a folder
  of the project (`assets` next to `assets/mesh.stl`), or the other way
  round, and a file named `solstice-web-project.json` are refused with a
  status message (they broke the run or *Save .zip*); a name that differs
  from another only by case is imported with a warning. The other files
  are imported.
- Opening a zip or a share link that holds a file and a folder of the same
  name is refused with a clear error instead of breaking the run (#37).
- The *+* (new file) button checks the name like share links and zips do
  (AUD-13): `../x`, `a//b` or an absolute path are refused, as they gave a
  project that could no longer be shared or saved as a zip, and an existing
  name is refused instead of emptying that file. Also refused: the zip
  manifest's name, and a file where a folder of that name exists (or the
  other way round). A name that differs from another only by case is
  accepted with a warning. The name is trimmed.
- The project is no longer lost silently above the storage quota (AUD-01).
  It is kept in IndexedDB, files as bytes and with no size cap of the app's
  own, instead of one base64 `localStorage` entry whose saves failed without
  a word above 5–10 MB (and which skipped files above 4 MB). A save that
  fails shows a warning and a *Not saved* mark until one succeeds again.
  Nothing is saved before the project is restored, and a saved project that
  cannot be read is kept rather than replaced. The project saved by earlier
  versions is moved over at the first start (ADR 0011).
- 3D view of scenes with many objects: each object now holds only its own
  vertices. All of them shared the whole vertex array, so normals were
  computed over, and uploaded for, every vertex of the scene once per object;
  the 393 heliostats of the solar tower example (847,000 triangles) crashed
  the browser out of memory.
- Release workflow: only `X.Y.Z` versions are accepted, and *Latest* goes
  to the highest `X.Y.Z` tag. A pre-release (`1.0.0-rc.1`) was accepted
  and, sorted after its final version by `sort -V`, could take *Latest*.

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

[Unreleased]: https://github.com/eguillot/solstice-web/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/eguillot/solstice-web/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/eguillot/solstice-web/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/eguillot/solstice-web/releases/tag/v0.1.0
