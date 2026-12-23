# 0005 — Vanilla JavaScript, Vite and three.js for the web app

- Status: accepted, amended 2026-12-13 (solstice-gui is integrated into
  solstice-web, not the other way round); how it comes in is decided by
  ADR 0012, which replaces one point of the amendment
- Date: 2026-12-06

## Context

The UI is a handful of panels around a 3D view and tables. Its value is the
engine; the UI should stay small and easy to read. It was first meant to be
embedded later in eguillot/solstice-gui (React + three.js); see the
amendment below.

## Decision

- Plain ES modules, no UI framework, no TypeScript (JSDoc where useful).
- Vite for the dev server (with COOP/COEP headers), worker bundling and the
  production build.
- three.js for the 3D view (same library as solstice-gui).
- Runtime dependencies: three.js only. Any new one needs an ADR.

## Consequences

- Few moving parts, fast builds, code readable without framework knowledge.
- Parsers and the runner are framework-agnostic and reusable from React.
- Larger UI features (YAML editor, charts) will need their own ADR.

## Amendment (2026-12-13): solstice-gui moves into solstice-web

solstice-web has become the application: it edits a project, runs the real
Solstice and reads its results in the browser. solstice-gui, the scene
editor in React + three.js, is to be **integrated into solstice-web**, not
the other way round.

- solstice-web stays the host: its build (Vite), its deployment (static,
  cross-origin isolated, ADR 0003), its project model (`project.js`, the
  YAML files Solstice reads) and its run path (ADR 0004).
- solstice-gui's features (scene editing in the 3D view, STL import, its
  open questions) come in as modules of this app, on the same three.js.
  *Replaced by ADR 0012: they come in as a package, with its own three.js.*
- Plain ES modules remain the default. Bringing React, or any other UI
  framework, in with solstice-gui's code is a new runtime dependency: it
  needs its own ADR (rule 6), weighed against porting its components to
  plain modules. That choice is made when the integration starts (made in
  ADR 0012: its library build as a package, React inside it only).
- The edited scene is the YAML file Solstice reads: no second scene format
  next to it.

Consequence: the M3 roadmap item "use solstice-gui's scene editor with this
engine" now means integrating solstice-gui here; an npm module of the
engine stays useful for other apps but is no longer the way solstice-gui
gets it.
