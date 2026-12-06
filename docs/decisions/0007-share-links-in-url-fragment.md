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
- The fragment is never sent to the server; the link itself carries the
  project wherever it is pasted.
- Opening a link replaces the current project after confirmation (none when
  there is no saved project), then the fragment is removed from the address
  bar. Paths are validated (relative, no `..`).
- Links above 32 kB trigger a warning (mail and chat apps may cut them);
  above ~2 MB (Chromium's URL limit) sharing is refused.

## Consequences

- Sharing works on any static host and keeps projects private to the people
  who exchange the link.
- The format is a contract: links already sent must keep opening. Any change
  bumps `v` and keeps a decoder for older versions.
- Large binary assets make long links; the zip download (roadmap) covers those.
