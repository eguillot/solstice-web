# Architecture decision records

| # | Decision |
| --- | --- |
| [0001](0001-compile-solstice-to-wasm.md) | Compile the real Solstice to WebAssembly |
| [0002](0002-emscripten-openmp-mimalloc.md) | Emscripten ≥ 7 with libomp and mimalloc for multi-threading |
| [0003](0003-static-hosting-cross-origin-isolation.md) | Static hosting with a cross-origin isolation service worker |
| [0004](0004-one-worker-per-cli-run.md) | Drive Solstice as a CLI, one Web Worker per invocation |
| [0005](0005-vanilla-js-vite-three.md) | Vanilla JavaScript, Vite and three.js for the web app |
| [0006](0006-symbol-clash-renaming.md) | Rename clashing internal symbols at compile time, check in the build |
| [0007](0007-share-links-in-url-fragment.md) | Share a project through a link in the URL fragment |
| [0008](0008-sun-position-computed-in-the-app.md) | Compute sun positions in the app (NREL SPA) and pass them as `-D` |
| [0009](0009-codemirror-editor.md) | CodeMirror 6 for the project file editor |
| [0010](0010-project-zip.md) | Save and open a whole project as a zip file |
| [0011](0011-project-in-indexeddb.md) | Keep the project in IndexedDB, and say when it is not saved |
| [0012](0012-solstice-gui-as-a-package.md) | solstice-gui as a pinned package, React inside it |

New ADR: copy the format (Status, Date, Context, Decision, Consequences),
next number, add it to this table.
