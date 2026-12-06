# 0005 — Vanilla JavaScript, Vite and three.js for the web app

- Status: accepted
- Date: 2026-12-06

## Context

The UI is a handful of panels around a 3D view and tables. Its value is the
engine; the UI should stay small, easy to read and easy to embed later (e.g.
in eguillot/solstice-gui, React + three.js).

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
