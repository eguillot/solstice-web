# 0007 — Share a project through a link in the URL fragment

- Status: accepted
- Date: 2026-12-06

## Context

Users want to send a scene to a colleague ("look at this case") without
exporting files, and the app is a static site with no backend or storage to
upload a project to. Projects are small text files (YAML), sometimes with an
STL or spectrum file.

## Decision

- A share link holds the whole project in the URL **fragment**:
  `…/#project=<data>`, `<data> = base64url(deflate-raw(UTF-8(JSON)))`.
  The JSON (`v: 1`) lists the files (text kept as text, binary files as
  base64), the scene and receivers roles, the active file and the run options
  (`web/src/share.js`).
- Compression uses the browsers' native `CompressionStream` /
  `DecompressionStream` (Safari ≥ 16.4): no new dependency.
- The fragment is never sent to the server (GitHub Pages or any static host).
  This privacy is towards the server only: the link itself carries the
  project, so anyone who can read the mail, chat or document where it is
  pasted can open the project.
- Opening a link replaces the current project after confirmation (none when
  there is no saved project), then the fragment is removed from the address
  bar. Paths are validated (relative, no `..`); file maps have no prototype,
  so a file named `__proto__` or `constructor` is an ordinary file, and roles
  must name an own file (`Object.hasOwn`).
- The decompressed size is capped at 64 MB, so that a small crafted link
  cannot exhaust the tab's memory.
- On a static host the page reloads once for cross-origin isolation
  (ADR 0003): `index.html` exposes `window.coiNoReload`, resolved as soon as
  it is known that no reload will happen; until then the fragment is left for
  the reloaded page (no fixed delay; a 10 s timeout only guards against a
  service worker that never takes control).
- Links above 32 kB trigger a warning (mail and chat apps may cut them);
  above ~2 MB (Chromium's URL limit) sharing is refused.

## Consequences

- Sharing works on any static host, and the server never sees the projects.
- The format is a contract: links already sent must keep opening. Any change
  bumps `v` and keeps a decoder for older versions.
- Large binary assets make long links; the zip download (roadmap) covers those.
