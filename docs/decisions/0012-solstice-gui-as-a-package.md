# 0012 — solstice-gui as a pinned package, React inside it

- Status: accepted
- Date: 2026-12-23

## Context

solstice-gui, the scene editor (React + three.js), is to be integrated here
(ADR 0005, amendment). That amendment left one choice open: bring React in,
or port the editor to plain modules. Since then solstice-gui has a library
build with one entry point, `mount(element, options)`, written for this app
(its `docs/EMBEDDING.md`, issue #56), and releases with a checksum.

Options considered:

- **Port the editor to plain modules.** Its React components are about 4,100
  lines, with their tests. The port would stop the editor's own work, then
  leave two copies to maintain.
- **Bring its sources in** and build them here: React, TypeScript and six
  more packages become direct dependencies, and this app takes over its
  build and tests. One copy of three.js and CodeMirror would remain.
- **An iframe**: full isolation, but no shared project, and messages for
  every edit and file.
- **Its library build, as a package.** React stays inside, as an
  implementation detail: this app calls `mount` and gets plain callbacks.

The last one was tried on a throwaway copy of this app (commit 357b620) with
solstice-gui 0.2.0, as a fourth layout mode. In Chromium, on the production
build with cross-origin isolation, desktop and phone:

- the MICROSOL-R example opens with its STL files; an edit in a form reaches
  the project and the text editor, and the undo history is still there after
  going to the text and back;
- nothing is fetched before the mode is first opened: the first load grows
  by 1 kB (gzip). Opening it loads 431 kB: 116 for the editor, 38 for React,
  274 for its 3D view (three.js included), 3 of styles. Its YAML tab adds
  126 kB, only when opened;
- three.js is there twice and says so in the console (a warning).

Not tried: a Solstice run from the edited project (that copy had no wasm
build).

## Decision

- solstice-gui is a **dependency pinned to a release**: the archive's URL in
  `web/package.json`, its SHA-512 in `package-lock.json`, checked by `npm ci`.
  No npm registry, no copy in this repository. The archive needs a
  `package.json` for that, which 0.2.0 lacks: the next release adds it
  (0.3.0, the version integrated first).
- **React is accepted inside that package only.** The code of this app stays
  plain ES modules without TypeScript (ADR 0005), and does not import React.
- It is loaded with a dynamic `import()` when its mode is first opened.
- **It gets its own mode in the layout switch**, on the full width: it has
  its own tree, 3D view and properties. The 3D view of this app stays the
  one of the results.
- **One editor at a time on the scene file.** `project.files` stays the only
  state: `onChange` writes the scene there, and it is saved as any edit. On
  entering the mode, the editor gets the file with `setYaml` only if its text
  changed elsewhere, so its undo history survives going back and forth. No
  live synchronisation between the two text editors.
- This app's text editor stays for every file (receivers, spectra, the
  scene too) and for the errors of a run (ADR 0009).
- Options passed to `mount`: `runDir: ''`, `guardUnsaved: false`, no file
  buttons, and the other YAML files left out of `assets`, so that the scene is
  chosen in one place, the *Scene* selector.
- **The editor keeps its YAML tab** (`panes` left at its default): its text
  follows the tree and the 3D view, and its 126 kB load only when the tab is
  opened. That synchronisation is inside solstice-gui only.
- **The editor's own layout switch** (*Text / Both / 3D*) shows only where
  the panes don't fit side by side, as on a phone: there it is the only way
  from the 3D view to the tree. On a wide screen it is hidden, as it would
  repeat this app's *Editor / Both / 3D & results* just above.

## Consequences

- An update is a new URL and lock entry in a pull request, with the e2e
  tests; Dependabot is not expected to propose it.
- About 260 kB (gzip) of three.js and CodeMirror are downloaded twice by who
  opens both editors. Sharing them would need a second library build with
  these packages external: to weigh if the size matters in use.
- A fix in the editor goes to solstice-gui and comes with its next release.
- solstice-gui's `THIRD_PARTY_LICENSES.txt` must be published with the app.
- The editor must not offer what this app decides. In 0.2.0 it still shows
  *Run from*, its own name, and its layout switch on wide screens: to be
  hidden there when embedded.
- The deployed site grows from 2.9 to 6.7 MB. About 1.85 MB of it is
  solstice-gui's built-in examples, never offered here: no visitor downloads
  them, but an offline cache might. The next release leaves them out of the
  library, or in a form this app can drop.
- Two calls are missing for later steps: apply a text as an edit (`setYaml`
  drops the undo history), and select the node at a place of the text (for
  the errors of a run). Neither blocks the first step.
