# 0009 — CodeMirror 6 for the project file editor

- Status: accepted
- Date: 2026-12-07

## Context

Projects are edited as YAML text. The plain `<textarea>` had no syntax
highlighting, no line numbers and no way to show where an error is, while
Solstice reports its input errors as `file:line:column: message`
(`solstice-outputs.md`). Rule 6 asks for an ADR before any new runtime
dependency.

Options considered:

- **Keep the textarea** with a highlighted overlay: line numbers, error marks
  and search would have to be rebuilt by hand, and an overlay drifts from the
  text on mobile browsers.
- **Monaco** (VS Code's editor): a few MB, web workers, poor support on
  phones and tablets.
- **Ace**: older, smaller, but its own module system and weaker mobile
  support.
- **CodeMirror 6**: modular ES modules, MIT, built for touch and screen
  readers, a YAML grammar (Lezer) and a lint extension for diagnostics.

## Decision

- The editor is CodeMirror 6 (`web/src/editor.js`), with only the packages
  needed: state, view, commands, language, lang-yaml, lint, search, and
  @lezer/highlight for the theme. No `codemirror` meta-package, no
  autocompletion (lang-yaml pulls @codemirror/autocomplete in, unused).
- Diagnostics:
  - while typing, in YAML files: tabs in indentation and syntax errors of the
    Lezer YAML grammar, as **warnings** (Solstice's own parser, libyaml,
    decides);
  - after a run: the errors Solstice wrote to its standard error, parsed by
    `parseSolsticeErrors` (pure, `parsers.js`), as **errors** on their file,
    line and column, until the file is edited or the next run. When a run
    fails on such an error, the file opens at its line and the status shows
    it.
- Each file keeps its own editor state (undo history, selection) while the
  page is open.
- CodeMirror and three.js go into their own chunks (`vite.config.js`):
  loaded in parallel, cached across releases of the app.
- The MIT notice is in `public/THIRD_PARTY_NOTICES.txt` (the minifier drops
  license comments).

## Consequences

- About 125 kB more to download (gzip; the app code is 30 kB, three.js
  138 kB, the WebAssembly build several MB).
- One more dependency family to keep up to date (all by the same maintainer,
  semver).
- The Lezer grammar is not libyaml: it may disagree on rare constructs, hence
  warnings only. On the 48 valid YAML files of the examples and of Solstice's
  reference tests it reports nothing, except the one file that really is
  invalid (a missing comma in a flow sequence).
- Tests drive the editor through `window.solsticeWeb.editor` or real key
  presses, no longer through a textarea's `value`.
