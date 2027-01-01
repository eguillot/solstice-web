# Architecture

solstice-web has two parts that only meet through files and command line
arguments:

1. **`wasm/`** — the Solstice command line program and its whole dependency
   chain compiled to a single WebAssembly module, `solstice.mjs` +
   `solstice.wasm`.
2. **`web/`** — a static web application that prepares input files, runs that
   module in Web Workers and visualises what it writes.

```
┌──────────────────────────── browser tab (cross-origin isolated) ────────────────────────────┐
│                                                                                              │
│  main thread                                                                                 │
│  ┌──────────────┐  ┌─────────────┐  ┌──────────────┐  ┌───────────────┐                      │
│  │ main.js      │  │ parsers.js  │  │ results.js   │  │ viewer.js     │                      │
│  │ UI; runs.js: │  │ output →    │  │ tables, CSV  │  │ three.js:     │                      │
│  │ run sequence │  │ JS objects  │  │              │  │ geometry, maps│                      │
│  └──────┬───────┘  └─────▲───────┘  └──────────────┘  │ paths         │                      │
│         │ runner.js       │ output files               └───────────────┘                      │
│         ▼ (one Worker per solstice invocation)                                               │
│  ┌──────────────────────────────────────────────────────────────────────────────┐           │
│  │ solstice.worker.js                                                            │           │
│  │  MEMFS /project ← project files      argv ← UI options                        │           │
│  │  solstice.mjs / solstice.wasm  (PROXY_TO_PTHREAD: main() runs in a pthread)   │           │
│  │    └─ pthreads = nested Workers on one SharedArrayBuffer:                     │           │
│  │         OpenMP threads (Monte Carlo loops), Embree tasking threads (BVH)      │           │
│  │  onExit → read -o output file(s) or collected stdout → postMessage            │           │
│  └──────────────────────────────────────────────────────────────────────────────┘           │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

## The WebAssembly module

Built by `wasm/build.sh` (details in [WASM_BUILD.md](WASM_BUILD.md)):

- Every library (RSys, Star-SP, Embree, Star-3D, Star-3DUT, Star-STL, Clipper2,
  Polygon, Star-CPR, Star-SF, Star-CEM, Solstice-Solver, Solstice-Anim,
  libyaml) is compiled with Emscripten as a static archive, then linked with
  Solstice's `main.o` into one module. There is no dynamic linking.
- Emscripten link settings that matter:

  | Setting | Why |
  | --- | --- |
  | `-pthread -fopenmp` | real threads; OpenMP from Emscripten's libomp port |
  | `-sPROXY_TO_PTHREAD` | `main()` runs in a pthread, so the worker hosting the module keeps its event loop free and can spawn more threads on demand |
  | `-sPTHREAD_POOL_SIZE=min(cores,32)` | pre-spawned thread workers |
  | `-sMALLOC=mimalloc` | dlmalloc's global lock serialised the threads (×2.3 on 4 threads once removed) |
  | `-sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=4GB` | scenes of any size up to the wasm32 limit |
  | `-sMODULARIZE -sEXPORT_ES6` | `createSolstice(options)` factory, one instance per run |
  | `-sEXIT_RUNTIME` | `onExit(code)` fires when `main()` returns |
  | `-sENVIRONMENT=web,worker,node -lnodefs.js` | the same file runs in the browser and in Node.js (tests, CLI) |
  | `-sEXPORTED_RUNTIME_METHODS=FS,NODEFS` | file system access from JS |

## Running Solstice: one worker per invocation

Solstice is a command line program: it parses `argv`, reads files, writes an
output and exits; its runtime cannot be reused after `exit`. `runner.js`
therefore creates a fresh Worker (and a fresh module instance) for each
invocation (ADR 0004). Cancelling a run is `worker.terminate()`.

`solstice.worker.js`:

1. imports the module from `solstice/solstice.mjs` (served from `public/`, not
   bundled: the Emscripten loader locates its `.wasm` and spawns its thread
   workers relative to its own URL);
2. in `preRun`, writes every project file under `/project` (subdirectories
   included, so a scene can reference `assets/room.stl`) and `chdir`s there;
3. streams stdout/stderr lines to the page;
4. in `onExit`, reads the requested output files (`-o …`) and posts them,
   with the size of the memory. It never shrinks, so this is the most the run
   used: near 4 GB, a failure is one of memory, which Solstice does not say
   (`failureMessage()` in `runs.js`). The module does not export its memory:
   the worker catches it as it is created.

**Progress** (`progress.js`): Solstice prints nothing during a computation,
one per sun direction (`-D`) or time (`-T`). The simulation and the rendering
therefore split the sun positions into invocations of consecutive positions,
each writing its result with `-o`, and concatenate the outputs: byte for byte
those of a single invocation (a fresh random generator per position, see
[solstice-outputs.md](solstice-outputs.md); checked with `cmp` on 100
positions in 32 invocations, and on 10 positions in groups of 1, 4 and 5).
The status bar shows the positions done out of the total, the elapsed time
and, after the first invocation, the time left.

Each invocation costs about 0.2 s whatever its size (production build,
tower plant, 4 threads, `-n 1`): about 70 ms to create the worker, send the
project and tear it down, 75 ms to import and instantiate the module and
start its thread pool, 75 ms in `main()` to read the scene. The worker
reports the start-up and the run time (`timings`; the run time includes the
scene read). `planInvocations` therefore sizes the groups as the run goes
(AUD-02): the first position runs alone, then each group gets as many
positions as fit in `TARGET_INVOCATION_MS` (2 s) at the time per position
measured so far, with `MAX_INVOCATIONS` (32) at most and no short last
group. Once two groups of different sizes have run, the fixed part of the
run time (the scene read) is taken out of that time per position. Without
the worker's timings, the time measured around the invocation is used
(start-up included: smaller groups). Short positions end up in a few invocations (32 positions
of 10⁴ realisations: 3 invocations, about 3 s instead of 10–16 s), and long
ones one by one, for a finer progress. Options with `-G` (random state
carried from one position to the next) keep a single invocation, with the
elapsed time only. The realisations are never split into chunks, which would change
the random streams. The results are not read from stdout: Emscripten proxies
each stdout line from the Solstice pthread to the worker's main thread,
which made an 8 MB output 24 times slower than `-o` (36 s against 1.5 s).
In *Options*, `-o` is refused (the app names the output files itself), and
so are sun options (`-D`, `-L`, `-T`, `-A`: they would be repeated in every
invocation; the *Sun* selector owns the positions).

## Run sequences (main.js, runs.js, runplan.js)

`runplan.js` (pure, unit tested) builds every command line from the values
of the inputs: `geometryArgs`, `simulationArgs`, `pathsArgs`, `renderArgs`,
the Options checks (`checkedOptions`: no `-o`, no sun option) and `-G`
(`isJoint`). `main.js` reads the inputs and shows the outputs (AUD-04).

`runs.js` (no DOM, unit tested) runs the actions of the user: geometry
preview, simulation, rendering. An action is one or several invocations and
works on a **snapshot** of the project, taken when it starts: an edit during
a run cannot mix two scenes in one result (AUD-16). It owns its command
lines, its located errors and its cancellation. There is one action at a
time: starting one replaces the one in progress, and opening another project
ends it (AUD-17); an action that was replaced tells the page nothing more.

*Results* and *Image rendering* remember the snapshot and the run options of
their run (`shownRuns` in `main.js`). At every change they are compared with
the current ones (`holdsOnly`, `resultOptions`), so the mark "changed since
this run" goes away when an edit is undone. The paths and the checksums do
not count, nor the realisations for a rendering. Opening another project
clears both tabs and the 3D view (AUD-23).

| Button | Invocations |
| --- | --- |
| example load / project restore | `-D <first> -g format=obj:split=object -o geometry.obj` |
| **Simulate** | geometry dump (as above), then `-t T -n N -D d -R rcv -o simulation.txt`, sun positions grouped into invocations of about 2 s, 32 at most (progress), then, if *Paths* > 0, `-n P -p default -o paths.vtk` |
| **Render** | `-t T -D d -r img=WxH:spp=S:rmode=M[:camera] -o render.ppm`, sun positions grouped as for *Simulate* (progress) |

In the *Location & time* sun mode with a Solstice algorithm (`psa`, `meeus`),
`-D …` is replaced by `-A algo -L lat,lon -T t1 -T t2 …` (only the first time
for the geometry dump and the paths). With `spa`, the app computes the sun
positions itself (`spa.js`, through `sunargs.spaPlan`), leaves out night
times, passes one `-D` per remaining time, and gives the parsed blocks their
time and location back (`annotateSpaBlocks`, only for blocks whose header
direction matches); see [sun-position.md](sun-position.md) and ADR 0008.
Each action (run, render, geometry preview) reads the sun inputs once
(`readSun()` in main.js, `{ args, plan, times }`) and keeps that plan for its own
outputs: no module-level state, so a preview or an edit during a run cannot
mislabel its blocks.

Extra options typed by the user are appended to every invocation.

## Parsing and visualisation

`parsers.js` turns the text outputs into plain objects
([solstice-outputs.md](solstice-outputs.md)). It has no DOM dependency and is
unit tested on real outputs (`web/tests/fixtures/`).

`viewer.js` (three.js, Z up) shows:

- the OBJ geometry, one mesh per material type, each with its colour
  (`mirror`, `matte`, `dielectric`, `virtual`…);
- receiver maps: each VTK triangle coloured by the selected cell array
  (colour palette of `colormap.js`, inferno by default, chosen by the user
  and kept in `localStorage`; min–max legend); the receiver's own mesh is hidden while
  its map is shown;
- radiative paths: line segments coloured by the path type lookup table written
  by Solstice;
- the sun direction as an arrow.

The objects of a plant are drawn in one call per material (`mergedmesh.js`),
since the number of draws, not that of triangles, slows a large plant down:
Odeillo has some 20,600 objects. The principle is that of solstice-gui (its
ADR 0009), with a plain `THREE.Mesh`: `solstice -g` gives the vertices in
place, and nothing is edited. A receiver whose map is shown is hidden by
collapsing its triangles in the index, still in one call; a ray only tests
the objects it comes near. Virtual surfaces, transparent, are drawn one by
one, from the farthest.

The camera moves in one of two modes (`setNavigation()`, kept in
`localStorage`): *fly* (`flycontrols.js`, the default) turns the camera on
itself and moves it at a speed set by the distance to what is in sight;
*orbit* is three.js's `OrbitControls`. *Fly + joystick*, the default on touch
screens, is *fly* with the pad (`flypad.js`), as in solstice-gui. Changing mode keeps the view; `place()`
puts the camera for both.

The status bar is one line under every area (`status()`), whatever the layout
(AUD-28). An error also opens the window `#error`, but for the preview of the
project restored at the start, which nobody asked for; once the window is
closed, the keyboard focus goes back to the button that started the action.

The 3D view can fill the page (`setViewOnly()`): a class on `body` hides the
rest by style, without the browser's full screen. A warning or an error
brings the rest back, since the status line is hidden with it.

What opens a project, an example or its geometry runs in `whileLoading()`
(`loading.js`), which puts a waiting wheel on the page. Reading a large scene
blocks the page, so no script could show or turn it: its delay of 1 second
and its turning are CSS animations of `opacity` and `transform`, which
browsers run apart. Same principle as solstice-gui, which has its own wheel:
in the scene editor mode, the app's is not shown for the geometry preview
(`data-view`), whose 3D view is hidden then. Runs keep their own progress, in
the status bar.

Without WebGL 2, `PlantViewer` gets a renderer that draws nothing: the scene,
the camera and the flux map ranges are still computed, so `main.js` calls it
as usual. `onDrawing` says that the view cannot draw, or that the browser took
its context back: `main.js` sets the class `no-3d` on `body` and shows
`#no-3d`; `thumbnails()` gives null. solstice-gui does the same on its side: a
message in place of its 3D view. The status bar says *Starting…* until `start()`: a small script
of `index.html` writes there any error met before.

Viewpoints (`viewpoints.js`) are a file of the project, `viewpoints.json`:
the browser storage, the zip and the share links keep it without a format of
its own. It changes no result: it is left out of the comparison that marks
results as outdated, and of the input checksums.

The *Results* tab lists the flux maps before the primaries table
(`renderMapCards()` in `results.js`), one card per map holding the selected
field: a thumbnail of the plant framed on the receiver (`viewer.thumbnails()`:
the view's own renderer, resized for one frame, a camera centred on the
receiver from the side the field describes, from above, showing most of the
plant, the receiver outlined; a click moves the 3D view there), the map in 2D
(`rasterizeMap()`, on the 3D view's colour scale) and its totals
(`mapStats()`: area, power = Σ estimate × area with its standard error, mean,
minimum and maximum density). The triangle estimates are correlated: the
power's error is not their quadratic sum but follows from the per-triangle
outputs and the number of realisations when a path crosses the map once,
marked approximate (≈) for curved receivers (OPEN_QUESTIONS Q10). Thumbnails
show the receiver in solid yellow rather than its flux colours, so they
depend on the map and the side only: rendered in one batch, kept until the
next geometry.

A map in 2D (`fluxmap.js`, pure, unit tested) is laid out by `mapLayout()`,
seen from the side its cell array describes:

- **plane** (planarity |Σ area vectors| / Σ areas ≥ 0.98): projected on its
  plane, "up" = +Z projected on it (+Y for a horizontal receiver).
  `Front_faces_*` is seen from the side the triangle normals point to,
  `Back_faces_*` from the other one, hence mirrored;
- **cylinder** (`mapCylinder()`: an axis that half of the area at least is
  parallel to, the wall's vertices on a circle within 1% of the radius):
  unwrapped, across = arc length R·θ, up = along the axis. The front side is
  the outside whatever the triangle winding (Solstice's convention,
  `docs/solstice-outputs.md`), the back side mirrored. An open cylinder is
  cut at the widest gap of its wall. A closed one is cut at −e1, from the
  geometry only, so that maps of the same tube compare at the same u;
  when the flux clearly comes from one side (|Σ w·dir| > 20 % of Σ w) the
  cut goes opposite it, snapped to 45°, so that the lit band stays in one
  piece. The reader and the PNG say where the cut is. Caps are discs above
  and below the band;
- **projected**: any other shape, on its mean plane, near and far parts
  overlapping (Q11: which side is front is not checked for them).

`rasterizeMap()` fills an RGBA buffer and an owner triangle per pixel; with
`maxAspect` the short side of a long thin receiver is stretched (a 12 m ×
0.44 m tube). `mapPointAt()` maps a pixel back to its triangle and to the 3D
point, by barycentric coordinates in the layout.

The **flux map reader** (`mapreader.js`, one `<dialog>`) opens on a click on
a card's 2D map. Its header picks the receiver and the cell array (front or
back, incoming or absorbed) among the maps of the result. Then: palette,
display range (common to all maps, the map's own, or typed), and the view:
turned by quarter turns and mirrored (`orient`, a 2×2 integer matrix applied
to the layout's (u, v), kept per receiver while the page is open), zoomed
and panned (wheel, drag, pinch, arrow keys and + −). `rasterizeMap()`
renders at the size of the view (`viewport`, `zoom`, `center`), so a zoom
stays sharp. An orientation marker shows three axes as seen in the view
(`mapFrameAt()`: right, up and out of the screen in 3D, at the centre of the
view for a cylinder), an arrow each, ⊙ or ⊗ along the line of sight: the
scene's, or the local axes of the receiver's shape, of its entity or of any
parent up to the scene. Those come from `sceneframes.js` (pure): the scene
file of the simulation read with the editor's YAML grammar
(`@codemirror/lang-yaml`, anchors and aliases resolved), and each frame
composed as Solstice does (sanim, rsys `d33_rotation`): rotation
`[a, b, c]` in degrees = Rx(a)·Ry(b)·Rz(c), then the translation, in the
parent's frame; a shape's own transform last. Checked against the geometry
Solstice dumps (`fixtures/geometry.obj`, `front-sides`). An entity under an
`x_pivot` or `zx_pivot` is turned by Solstice for each sun position: its
frame is not computed (rule 1) and is offered disabled. Below:
the value under the pointer (estimate ± standard error, triangle, position;
announced to screen readers on a click), a note on the layout and the map's
totals (`mapStats()`).

A **region of interest**, a rectangle or an ellipse dragged in the reader,
is stored in the metres of the un-turned layout (`image.base`), so it
follows turns, mirrors and zoom, per receiver and side. `roiStats()` (pure,
`fluxmap.js`) clips each triangle of the layout by the region's polygon
(`roiPolygon()`: the ellipse as a 128-gon of the same area; Sutherland–Hodgman
against a convex region) and weights its power, area and standard error by
the fraction inside; the error is Q10's formula, marked approximate unless
no triangle is cut and the receiver is planar.

Flux densities are shown in W/m² or in suns (1 sun = 1000 W/m², `units.js`),
a general option of the top bar kept in `localStorage`: the legend, the
cards, the reader and the PNG follow; Solstice's outputs and the CSV exports
stay in W/m².

Flux map export: the CSV holds one row per triangle (receiver, index,
centroid, area, estimate, standard error). The PNG is one image of every
receiver map holding the selected field, laid out as above, on the colour
scale and palette of the 3D view (common to all receivers, so they compare);
`fluxmap-png.js` lays out the images, colour bar and captions on a canvas,
with a warning under projected receivers (use the CSV for them). Each map
has rulers in metres (`mapRulers()`, `niceTicks()`: round ticks in the view's
(u, v), the reader's "in the view" coordinates). The reader's **PNG** draws
one map as shown there: `orient` (its directions named in the captions,
`orientNames()`), its colour range, and its region of interest outlined
(clipped to the map) with `roiStats()` in the captions.

## Provenance (AUD-03)

`build-info.mjs` reads, at build time, the app version (`package.json`), the
git commit, the commits since the version's tag, uncommitted changes, and
the Solstice commit and emsdk version pinned in `wasm/build.sh` (plus the
Solstice version of the fetched sources, `config.mk`) and the version of the
installed solstice-gui; `vite.config.js` injects them as `__BUILD_INFO__`.
`provenance.js` (pure, unit tested) turns them, with the command lines of a
run (every invocation of the action, each with its `-t`) and its date, and
optionally the SHA-256 of every project file, into:

- the top bar label, `solstice-web 0.3.0+11 (b103f23) · Solstice 0.11.0`
  (`+11`: commits after the tag `v0.3.0`; `+?`: tag not found, e.g. a
  shallow clone, so maybe not the release; `-dirty`: uncommitted changes),
  or `0.3.0+11` alone below 1270 px wide. A click opens the *About* window:
  the whole build, solstice-gui's version, the threads and the browser, to
  copy into a bug report (`aboutEntries()`);
- `# key: value` header lines of the CSV exports (flux maps, results);
- PNG `iTXt` chunks (`Software`, `Comment`; UTF-8, uncompressed) of the
  flux map and rendering images, pixels unchanged;
- `simulation-provenance.txt`, the sidecar of the raw output, which stays
  byte for byte Solstice's (`solpp` and other tools read it);
- `savedWith` in the project zip manifest (app, commit, Solstice, emsdk;
  ignored when opening).

*Input checksums* (run option, off by default) adds one
`input: <sha256>  <path>  modified <date>` entry per project file, hashed
with Web Crypto when the run starts. The date is the file's `lastModified`
at import, kept with the project; it is `unknown` for files bundled,
created or edited in the app.

The thread count is part of it because Solstice results depend on it
([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q6).

`cameraForSolstice()` converts the three.js camera into `-r pos=…:tgt=…:up=…:fov=…`
(Solstice expects a horizontal field of view in [30, 120] degrees).

## Project state

The project is `{ files: {path: Uint8Array}, scene, receivers, active,
modified }` (`modified`: import dates). `project.js` (pure, unit tested,
AUD-04) holds every change to it: replacing it (example, share link, zip,
saved project), importing files, creating, editing and removing one, with
the roles, the open file and the dates kept consistent; `main.js` shows it
and saves it. Text files are edited with CodeMirror 6 (`editor.js`, ADR
0009): YAML highlighting, line numbers, search, warnings for YAML syntax
while typing, and the errors of the last Solstice run on their lines
(`parseSolsticeErrors`); binary files (e.g. binary STL) are kept as bytes.
Text is read as UTF-8: a file in another encoding is said above both editors
(`encodingWarning`), and an edit keeps a byte order mark (`textBytes`). The
project and run options are persisted to IndexedDB (`storage.js`, ADR 0011):
one record with the files as bytes, saves queued and coalesced, a status
warning and a *Not saved* mark while saving fails; a page being left writes
at once (`saveNow`) and commits its transaction without waiting for the
request, or the browser would abort it; the `localStorage` entry of versions
up to 0.2.0 is migrated.

**Scene editor** (`sceneeditor.js`, ADR 0012): solstice-gui, a package
pinned to a release, in its own layout mode, imported when the mode is first
shown. `project.files` stays the only state. Every edit writes the scene
file there (`editFile`, then the debounced save, as for the text editor).
When the mode is shown, or the project replaced while it is, `sync()`
compares the project with what the editor holds and gives it only what
changed: the text (`setYaml`, which drops its undo history), the other files
(`setAssets`, without the YAML ones), the run form's sun when it is a single
`-D` direction (`setSun`). A sun set in the editor goes to the form the same
way (`onSun`), only over a single direction typed under *Directions*. While
a new text opens, the editor is inert, so that an edit of the old text
cannot reach the project. Solstice's errors in the scene file
(`showErrors()`) are given once the editor holds its text, and only if it is
the text Solstice ran on (`setDiagnostics`); the node of the first one is
selected when the mode is next shown (`selectAt`). A replaced project is
always opened again (`forget()`): its undo history must not cross over.
In a large scene, solstice-gui reports what is typed after a pause: a page
being left asks for it first (`flush()`, before `saveNow`).
Leaving the mode refreshes the text editor. The build publishes the licences
of the packages solstice-gui bundles as
`THIRD_PARTY_NOTICES-solstice-gui.txt` (`vite.config.js`).

**Project zip** (`zip.js`, `projectzip.js`, ADR 0010): *Save .zip* writes
the project files and a manifest, `solstice-web-project.json` (roles, active
file, run options, the share link's `v: 1` fields); *Import* of a zip opens it
as the project. A zip without manifest (a zipped folder) opens with guessed
roles. ZIP reading and writing use the browsers' deflate and a CRC-32; paths
are checked before use and the uncompressed size is capped at 256 MB.

**Share links** (`share.js`, ADR 0007): *Share* compresses the project (files,
roles, run options) into the URL fragment, `#project=<base64url(deflate-raw(JSON))>`,
and copies the link. At start-up, a page whose URL holds such a fragment opens
that project (after confirmation if a project is saved), then clears the
fragment. When the page is about to reload for cross-origin isolation, the
fragment is left for the reloaded page: `index.html` resolves
`window.coiNoReload` once it knows no reload will happen. Decoding is capped
at 64 MB and file maps have no prototype (any file name is safe).

## Cross-origin isolation

`SharedArrayBuffer`, hence pthreads, is only available to cross-origin isolated
pages (ADR 0003):

- `vite dev` / `vite preview` send `COOP: same-origin` and `COEP: require-corp`
  (`web/vite.config.js`);
- on static hosts, `index.html` registers `public/coi-serviceworker.js`, which
  re-serves every response with these headers, and reloads once.

The header shows whether the page is isolated and how many cores are
available.

## Module map

Where each part lives (kept here rather than in `AGENTS.md`, which only
points to it). Update it when a module is added, renamed or changes role.

| Path | Purpose |
| --- | --- |
| `wasm/build.sh` | fetch pinned sources, apply patches, build every library statically, link `solstice.mjs/.wasm` |
| `wasm/patches/` | minimal portability patches, one `<dir>.patch` per source tree |
| `wasm/solstice-node.mjs` | Node.js CLI wrapper (NODEFS mount of the host file system) |
| `wasm/.work/` | git-ignored: sources, builds, install prefix |
| `tests/reference.sh` | native upstream test driver + wasm build on `yaml/*.ref`, then `tests/sun-position.mjs` |
| `CITATION.cff` | citation metadata; version and date updated with each release |
| `scripts/release-notes.sh` | release notes of a version, from its `CHANGELOG.md` section (used by the Release workflow) |
| `tests/sun-position.mjs` | `-A psa\|meeus` sun positions of the wasm build against JPL Horizons (`meeus`: known offset) |
| `web/index.html`, `web/src/style.css` | page: every control and its tooltip; styles, compact and touch screens |
| `web/vite.config.js` | build, COOP/COEP headers of the dev and preview servers, build information, licences of solstice-gui |
| `web/src/main.js` | composition root: UI wiring, inputs of the runs and display of their outputs |
| `web/src/runs.js` | the actions that run Solstice, one at a time: project snapshot, invocations, progress, errors, cancellation (no DOM) |
| `web/src/project.js` | project state: files, scene and receivers roles, open file, import dates; every change to them (no DOM) |
| `web/src/runplan.js` | command line of every invocation (geometry, simulation, paths, rendering), Options checks (no DOM) |
| `web/src/runner.js` | main-thread side of a run: one Worker per solstice invocation |
| `web/src/solstice.worker.js` | writes files to MEMFS, runs solstice, returns outputs |
| `web/src/editor.js` | CodeMirror 6 editor (ADR 0009): YAML warnings, Solstice error locations |
| `web/src/sceneeditor.js` | scene editor mode: solstice-gui loaded on demand and kept in step with the project (ADR 0012) |
| `web/src/parsers.js` | pure parsers: simulation output, OBJ, VTK, PPM, error locations (no DOM) |
| `web/src/results.js` | HTML tables of simulation results, flux map cards, CSV rows |
| `web/src/fluxmap.js` | flux maps in 2D: totals, layouts (plane, unwrapped cylinder, projected), raster, point lookup, region of interest, CSV rows (no DOM) |
| `web/src/fluxmap-png.js` | flux map PNG on a canvas: every map of a field, or the reader's view (turns, region); colour bar, rulers in metres, captions |
| `web/src/mapreader.js`, `colormap.js`, `units.js` | flux map reader dialog (receiver and map, palette, range, turns, mirrors, zoom, axes marker, value under the pointer, region of interest); colour palettes and flux units, W/m² or suns (no DOM) |
| `web/src/sceneframes.js` | scene file read as YAML (editor's grammar); frames of entities and shapes composed as Solstice does, pivots flagged (no DOM) |
| `web/src/share.js` | share links: project in the URL fragment (ADR 0007) |
| `web/build-info.mjs`, `web/src/provenance.js` | build version, commit and Solstice revision (injected by Vite); provenance of results in exports (AUD-03, no DOM) |
| `web/src/storage.js` | project persistence in IndexedDB, legacy localStorage migration (ADR 0011, no DOM) |
| `web/src/zip.js`, `projectzip.js` | ZIP files; project as a zip with a manifest (ADR 0010, no DOM) |
| `web/src/bytes.js`, `paths.js` | base64 and (de)compression streams; project file paths, checked everywhere a name enters the project (no DOM) |
| `web/src/sunargs.js` | sun positioning arguments (-D, or -A -L -T), validated (no DOM) |
| `web/src/spa.js` | NREL Solar Position Algorithm; periodic terms in `spa-tables.js` (no DOM) |
| `web/src/localtime.js` | time zones (UTC, offsets, IANA via `Intl`) to UTC, solar noon (no DOM) |
| `web/src/progress.js` | sun positions grouped into invocations, progress, time left (no DOM) |
| `web/src/viewer.js` | three.js view: geometry, flux maps, paths, navigation (fly or orbit) |
| `web/src/assets/3d-view.webp` | example of the 3D view, shown where there is no WebGL |
| `web/src/loading.js` | the waiting wheel of what takes more than 1 s to load |
| `web/src/mergedmesh.js` | objects of one material drawn in one call, hidden one by one (three.js only) |
| `web/src/flycontrols.js` | fly mode of the 3D view: mouse, touch and keys move the camera (three.js only) |
| `web/src/viewpoints.js` | viewpoints of the 3D view, read and written in `viewpoints.json` (no DOM) |
| `web/src/flypad.js` | pad of *Fly + joystick*: a stick and two buttons |
| `web/src/examples/` | bundled example projects, `index.js` registry, `about.js` texts of the information window (no DOM) |
| `web/public/coi-serviceworker.js` | adds COOP/COEP headers on static hosts |
| `web/tests/` | unit tests of the modules without DOM, `fixtures/` (real Solstice outputs) and the scripts that make them (`make-*`), `e2e/` |
| `web/tests/guide-screenshots.mjs` | `npm run screenshots`: the images of the user guide and the README, from the production build |
| `docs/` | architecture, wasm build, output formats, sun position, roadmap, ADRs, open questions |
| `docs/audits/` | dated audits and UX audits (skills `audit`, `ux-audit`); findings `AUD-nn` mirrored by GitHub issues, closed by the commits that name them |

## Tests

| Level | Tool | What |
| --- | --- | --- |
| engine | `tests/reference.sh` | upstream `test_solstice_simulation` driver on the 9 `yaml/*.ref` cases, wasm build run by Node.js |
| modules without DOM | `web/tests/*.test.js` (`node --test`) | every output format on real fixtures, energy balance, OBJ index quirk; project, runs, command lines, sun position, flux maps, zip, share links, storage |
| app | `web/tests/e2e/smoke.mjs` (Playwright) | every example, flux map export, the scene editor (edit, run, undo, reload), runs edited, stopped or replaced, share links (also on a header-less static host, through the service worker reload) and one rendering on the production build, no console error |

CI (`.github/workflows/pages.yml`) runs all three before deploying: the engine
tests in the `reference` job, the others in the `build` job, side by side.
