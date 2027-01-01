# User guide

Solstice Web runs [Solstice](https://www.meso-star.com/solstice/solstice.html)
in the browser: a project (a scene, a receivers file and the files they
use) is edited on the left, run with **Simulate**, and its results are shown
on the right. The engine is Solstice itself, compiled to WebAssembly: the
input files and the results are those of the
[manual pages](https://www.meso-star.com/solstice/solstice-docs.html), which
remain the reference for the scene format.

- [Open a project](#open-a-project)
- [Run a simulation](#run-a-simulation)
- [Read the results](#read-the-results)
- [Render an image](#render-an-image)
- [Keep and share a project](#keep-and-share-a-project)
- [Browsers and hardware](#browsers-and-hardware)
- [Privacy: what leaves the browser](#privacy-what-leaves-the-browser)
- [Versions](#versions)
- [Cite](#cite)

![Tower plant example after Simulate: the scene in the editor, the plant, its radiative paths and the receiver flux map in the 3D view](images/guide-simulate.png)

## Open a project

- **Examples…**, at the top of the page: a bundled project: solar towers
  (Thémis among them), beam downs (a test case and the Weizmann Institute),
  solar furnaces (Odeillo, NREL, PSA SF60, PSI and one like the DLR's), a
  parabolic dish, parabolic troughs (one plant like Andasol 1, small ones on
  a roof), linear Fresnel collectors (eLLO, the roof of the Cyprus
  Institute). The header of each scene says what is measured, rebuilt or
  assumed. The name gives the size and the number of mirrors, secondary ones
  included. Its geometry is shown at once. The largest are the plants like
  Noor III, Dunhuang (some 400,000 mirrors each) and Andasol 1 (210,000):
  they take several seconds to open, and more than 10 in the **Scene
  editor**, with up to 1 GB of memory there; prefer a computer to a phone.
  An example replaces the current project, after a question if its files
  were changed. A wheel turns when loading takes more than 1 second.
- The **i** button next to it says, for each example, what it is, what is
  simplified, things to try and where it comes from, with links; the header of
  the scene file has every detail. **Open this example** opens it from there.
- **Import**: add files from disk (YAML, STL, spectra…), or open a project
  saved as a `.zip`. Files referenced by the scene must be imported with the
  same relative path as in the scene.
- **New**: an empty project with a scene and a receivers file.
- **+** in the file tabs creates a text file; **×** removes one.
- Text files are read as **UTF-8**. Another encoding (Windows-1252,
  Latin-1, UTF-16) is said above the editor: an edit there would lose the
  characters it cannot show. Solstice itself refuses a YAML file in
  Windows-1252 or Latin-1 with an accent, even in a comment, with an error
  at line 1. Save the file as UTF-8 and import it again.

**Scene** and **Receivers** choose the two roles among the YAML files of the
project ([solstice-input(5)](https://www.meso-star.com/solstice/man/man5/solstice-input.5.html),
[solstice-receiver(5)](https://www.meso-star.com/solstice/man/man5/solstice-receiver.5.html)).
The editor highlights YAML and warns on its syntax while you type; Solstice
checks the rest at each run, and its errors are marked on their lines.

With the keyboard, **Tab** indents in the text editor: press **Escape**,
then **Tab**, to move on to the next control. In the tabs of the results
(**3D view**, **Results**…), the arrow keys go from one to the next.

**Scene editor**, **Editor**, **Both** and **3D & results** (top bar)
choose what is shown; on a phone, one area at a time, and **Settings** shows
or hides the settings of a run described below.

### Scene editor

![Scene editor: the tree of the tower plant, its 3D view with the sun rays on the heliostats, and the properties of the selected heliostat](images/guide-scene-editor.png)

**Scene editor** edits the scene file without writing YAML
([solstice-gui](https://github.com/eguillot/solstice-gui)): the tree of the
scene on the left, its 3D view, and the properties of the selected node on
the right. It loads when first opened (about 440 kB
compressed, 570 kB with its *YAML* tab).

- An edit changes the YAML of that value only: comments and formatting stay.
  It is saved with the project, and **Editor** shows it. Undo and redo are in
  the bar at the top; they start again if the scene is edited in **Editor**.
- Its **YAML** tab shows the same file as text, following the tree.
- The menu over its 3D view chooses how to move: **Fly**, through the scene,
  **Fly + joystick**, the one chosen at first on a touch screen, or
  **Orbit**, around a point. The house button shows the whole scene again.
- The field above the tree finds a node by its name or anchor, closed lines
  included: Enter goes to the next one, Shift+Enter to the previous one.
- In a large scene, the tree and the 3D view follow what you type after a
  pause of half a second, or at once with Enter. **Follow typing**, in the
  options of the 3D view, changes that until the page is reloaded.
- The scene edited is the one chosen as **Scene** in the **Editor**; the
  receivers file is edited there too.
- Heliostats and other pivots are turned for the *Sun direction* shown over
  the 3D view. It is that of the run form when the form holds a single one
  under **Directions**, and changing it in either place changes the other.
  With several directions, or **Location & time** at several times, the scene
  editor's is for its own view only. With **Location & time** at one time
  (`spa`), it starts from the sun of that time, and the form is not changed.
- To run the edited scene, go to **3D & results** and **Simulate**; its 3D
  view shows the scene of the last run.
- It checks the scene against the Solstice format as you edit: what it finds
  is listed at the bottom, with a link to the rule (*spec*).
- When a run fails on the scene file, open the **Scene editor**: Solstice's
  errors are listed at the bottom, marked *Solstice*, and the node of the
  first one is selected. A click on an error selects its node. They go when
  the scene is edited; the next run checks it again.

## Run a simulation

1. **Sun**: either **Directions**, one or more `azimuth,elevation` pairs in
   degrees separated by `;` (azimuth 0° = +X, counter-clockwise, Z up), or
   **Location & time**: latitude and longitude, times and their time zone,
   and the algorithm that computes the sun position (`spa`, computed by the
   app, the most accurate; `psa` and `meeus`, computed by Solstice; see
   [sun-position.md](sun-position.md)). Times when the sun is below the
   horizon are left out (`spa`) or flagged.
2. **Realisations** (`-n`, shown with thousands separators, typed with or
   without them: `1 000 000` or `1000000`; room for 1 000 000 000; at most
   4 294 967 295 in the web build, where Solstice reads it as a 32-bit
   number),
   **Threads** (`-t`, the cores of this computer by default) and **Paths**:
   the number of radiative paths drawn in the 3D view (0 for none).
3. **Options**: other `solstice` options, e.g. `-G istate=rng.state` (start
   the random generator from a state file of the project). `-o`
   and the sun options are refused: the app names the output files and the
   *Sun* selector owns the sun positions.
4. **Simulate**. The status bar, at the bottom of the page, shows the sun
   positions done, the elapsed time and the time left; **Stop** cancels.
   The **Log** tab holds every command line and what Solstice printed. An
   error is shown over the page:
   **Show the log** opens that tab, and the message stays in the status bar.
   Only there for a project already in error when the page opens.
   The files may be edited during a run: it uses them as they were when it
   started. Opening another project ends it.

Several sun positions are run in a few invocations of Solstice, whose
outputs are byte for byte those of a single invocation.

## Read the results

![Results tab: global results and receivers with their standard errors, then a flux map card](images/guide-results.png)

- **3D view**: the plant, the sun direction, the radiative paths (coloured by
  outcome) and the receiver flux maps, with their colour scale. **PNG**
  or **CSV**, beside *Save*, exports the maps of the quantity shown: the
  PNG with rulers in metres, the CSV with one row per triangle (centroid,
  area, estimate, standard error).

  Two ways to move, next to the *home* button:

  | | Fly (default): through the scene | Orbit: around a point |
  | --- | --- | --- |
  | drag, or one finger | look around | turn around the point |
  | wheel, or pinch | forward and back, towards the pointer | zoom |
  | right drag, or two fingers | slide sideways, up and down | the same |
  | keys, after a click in the view | W A S D or arrows to move, E / Q up and down, Shift faster | |

  The keys are those of a QWERTY keyboard, by their place: Z Q S D and E / A
  on an AZERTY one. The nearer the objects, the slower the moves; the camera
  goes through them. The *home* button, a double click or a double tap goes
  back to the first view, of the whole scene.

  **Fly + joystick**, chosen at first on a touch screen, adds over the view a
  stick to move and two buttons to go up and down, while another finger looks
  around. The open legend takes their place, and a view too low for them says
  so.

  The button at the top right of the view hides everything but the 3D view,
  which then fills the page; the same button, or Esc, brings the rest back.
  So does a warning or an error, to be read in the status line.

  **+ Viewpoint** keeps the current view under a name; a click on the name
  goes back to it, its cross removes it, and the same name again replaces
  it. The viewpoints are a file of the project, `viewpoints.json`: saved,
  shared and exported with it. To take them to another project, open the
  file in the editor, **Download** it, and **Import** it there. Solstice does
  not read it. The Odeillo example comes with three.
- **Results**: for each sun position (selector), the global results, the
  receivers, the flux maps and the primaries, each estimate with its
  standard error, as defined in
  [solstice-output(5)](https://www.meso-star.com/solstice/man/man5/solstice-output.5.html).
  Each flux map has a card: the plant framed on the receiver (a click shows
  it in the 3D view), the map in 2D on the 3D view's colour scale, its area,
  its power with a standard error, and the mean, minimum and maximum flux
  density. **Quantity** chooses the map shown. A click on the 2D map opens
  the **reader**: any receiver and map of the result, palette and range,
  quarter turns and mirrors, zoom and pan (wheel, drag, pinch, arrow keys),
  the axes of the scene, or of the receiver's shape, its entity or a parent
  entity (not under a pivot, which turns with the sun), as seen in the view,
  and the value under the pointer. **Region** draws a rectangle or an
  ellipse by dragging on the map: its area on the receiver, its power ±
  standard error, and its mean, minimum and maximum flux density; a
  triangle cut by the edge counts by its part inside. **Clear region**
  removes it; *None* makes a drag pan again. **PNG** in the reader saves
  the map as shown (turns, mirrors, colour range), with rulers in metres
  and the region drawn and measured.
  **Flux unit**, at the top of the page, shows flux densities in W/m² or in
  suns (1 sun = 1000 W/m²); the CSV files stay in W/m².
  The primaries table gives the flux from each primary to each receiving
  side, *front* and *back*: **To the receivers** chooses the absorbed or the
  incoming flux, shown first when the receivers absorb nothing, as the
  transparent targets of Odeillo and Thémis. The choice stays until another
  scene or project is opened. **CSV** exports the tables, with every quantity
  from each primary to each side (rows `receiver_x_primary`, the primary in
  the last column); **Raw output** downloads the file written by Solstice,
  unchanged (for `solpp` and the other tools of Méso-Star).
- **Provenance**: every export says how it was made. CSV files start with
  `# ` lines, PNG files carry text chunks, and **Provenance** downloads a
  sidecar of the raw output. They give the version and commit of the app,
  the Solstice revision, the date, the thread count and every command line;
  with **Input checksums** set to SHA-256, also the checksum and import date
  of every project file. Results depend on the thread count, so keep it to
  reproduce a result.

The scene and the time of the run are written above the results, with a
warning if the project or the run options have changed since; undoing the
change removes it. Opening another project clears the results. The same
holds for **Image rendering**.

## Render an image

**Image rendering**: size, samples per pixel, and path tracing or draft ray
casting. **📷 3D view** takes the camera of the 3D view; **🖼 Render** renders
one image per sun position, each with a **PNG** button.

## Keep and share a project

- The project and the run options are **saved in this browser**
  automatically, and come back on the next visit. A *Not saved* mark appears
  if the browser refuses to store it (e.g. quota exceeded).
- **Save .zip** downloads the whole project: files, roles and run options.
  **Import** opens it again, here or in another browser.
- **Share** copies a link that holds the whole project, compressed. Large
  projects give long links; a link longer than about 2 MB (Chromium's URL
  limit) cannot be opened: use **Save .zip** instead.
- **Download** saves the file open in the editor.

## Browsers and hardware

| Browser | Status |
| --- | --- |
| Chrome, Edge, Chromium (desktop) | checked: the CI runs every example in Chromium |
| Firefox, Safari (desktop), recent versions | expected to work (they have every feature listed below), not checked |
| Safari on iPhone / iPad | opened on an iPhone with the Odeillo example (December 2026); the memory of the build may be refused on others ([Q9](OPEN_QUESTIONS.md)) |

The app needs WebAssembly with threads and SIMD, `SharedArrayBuffer` (the
page must be *cross-origin isolated*: the server or the bundled service
worker sends the headers; on the first visit the page may reload once for
that), module Web Workers, WebGL 2, IndexedDB and `CompressionStream`. The
top bar shows *multi-threaded* and the number of cores when the page is
isolated; otherwise reload it.

Without WebGL 2 (an old browser, or hardware acceleration turned off in its
settings), the 3D view is replaced by a note, in the scene editor too. The
rest works: the text editor, the tree, forms and text of the scene editor,
simulations, results, image renderings.

Hardware: any recent computer. The computation uses every core given in
**Threads**; its time grows with the number of realisations and the size of
the scene. A scene and its run must fit in 4 GB of memory (32-bit
WebAssembly); what a run needs grows with the threads and the realisations.
If a run fills that memory, the error says so: lower **Threads** first,
then **Realisations**. The **Log** tab gives the memory each run used.

Only the largest scenes come near the limit. Memory of a run of the largest
example, Dunhuang (417,725 mirrors), in GB, for one sun position; indicative:

| Threads | 1 | 2 | 3 | 4 | 8 | 16 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 10,000 realisations | 1.2 | 1.4 | 1.4 | 1.4 | 1.5 | 1.6 |
| 20,000 realisations | 1.7 | 2.0 | 2.2 | 2.2 | 2.5 | 2.5 |
| 50,000 realisations | 2.2 | 2.7 | 3.2 | 3.5 | 4.0 | fails |
| 100,000 realisations | 2.2 | 3.0 | 3.7 | fails | fails | fails |
| 1,000,000 realisations | 2.2 | 3.0 | 4.0 | fails | fails | fails |

Its 20,000 realisations fit with every number of threads tried, up to 32.
Above, set **Threads** to 2: it holds up to 1,000,000 at least. With 4
threads, a run fails from 90,000 realisations; with 10 or more, from 50,000,
and now and then before.

## Privacy: what leaves the browser

Nothing about a project leaves the browser, by design (static hosting,
[ADR 0003](decisions/0003-static-hosting-cross-origin-isolation.md); share
links in the URL fragment, [ADR 0007](decisions/0007-share-links-in-url-fragment.md);
storage in the browser, [ADR 0011](decisions/0011-project-in-indexeddb.md)):

- Solstice runs in the page, on this computer. No file, scene or result is
  sent to a server; there is no account, no analytics and no third-party
  script.
- The project is saved in the browser's own storage (IndexedDB) on this
  computer.
- A share link holds the project in its `#…` fragment, which browsers do not
  send to the server. Whoever receives the link receives the project, and
  the mail or chat service that carries it can read it. The link, project
  included, also stays in the browser history of whoever opens it, and in
  their synced history if browser sync is on.
- The site is static files. Its host sees the requests for those files (the
  address of the computer, as for any web page), not what is done with
  them.
- The *Guide*, *Solstice*, *Solstice manual* and *Source code* links open
  other sites.

## Versions

The version of the app is next to its name, at the top of the page. A click
on it opens a window with the details: commit and date of the build, versions
of Solstice and of the scene editor, threads, browser. **Copy** takes them
all, e.g. for a bug report.

## Cite

Cite Solstice and its validation article, and the version of Solstice Web
you used (it is in every export, see *Provenance*). The references are in
the [README](../README.md#credits-and-references) and in `CITATION.cff`
(*Cite this repository* on GitHub).
