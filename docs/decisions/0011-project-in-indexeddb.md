# 0011 — Keep the project in IndexedDB, and say when it is not saved

- Status: accepted
- Date: 2026-12-08

## Context

Up to 0.2.0 the project lived in one `localStorage` entry: every file
base64-encoded in a JSON string, written on each change, errors ignored.
`localStorage` holds 5–10 MB per origin, and base64 adds a third. Once a
project went over the quota every later save failed silently: a reload
brought back an old state, with no message (audit 2026-12-07, AUD-01).
Files above 4 MB were also skipped without a word. STL meshes of a few MB
are common in Solstice projects.

## Decision

- The project is one record in IndexedDB (database `solstice-web`, store
  `projects`, key `current`): `{ version: 1, files: {path: Uint8Array},
  scene, receivers, active, options }`. Files are stored as bytes, with no
  base64 and no size cap of the app's own. IndexedDB is a browser API:
  **no new dependency**.
- `storage.js` holds the logic without DOM: the backend is injected
  (`indexedDbBackend()` in the browser, an in-memory one in the unit tests).
  Saves are asynchronous and serialized: a burst of saves writes the one in
  progress and then only the last one requested.
- Nothing is saved before the project is set: restoring is asynchronous, and
  a save in that window (a run option changed while a large record is read,
  or during the wait for a share link) would replace the project by an empty
  one. `main.js` turns saving on once start-up has set the project, and the
  store never writes a record without files.
- A record that cannot be read (a read error, or a format version other
  than `RECORD_VERSION`) is not "no project": the app warns, keeps the
  *Not saved* mark, opens the first example and does not save it, until the
  user opens a project (example, *New*, *Import*, share link). The record is
  then still there for a later start or another version of the app.
- Pending editor changes are saved when the page is hidden
  (`visibilitychange`, reliable on mobile) and on `pagehide`. The write is
  asynchronous. *Amended 2026-12-23*: it goes ahead of the queue and its
  transaction is committed explicitly (`commit()`). Without that, the
  transaction waited for an event the page was no longer there to receive,
  and was aborted: in Chromium, no edit made just before a reload was kept
  (0 of 12), and all of them are now (12 of 12, also with a 12 MB project).
  Firefox and Safari were not measured.
- Every failure is reported: a status warning the first time, and a *Not
  saved* mark next to the file roles, whose tooltip gives the reason, until
  a save succeeds again (then a status says so). The project zip (ADR 0010)
  is the durable copy the warning points to.
- Migration: when IndexedDB holds no project, the `localStorage` entry of
  older versions (`solstice-web-project-v1`) is read; it is removed once a
  save to IndexedDB succeeds, which also frees its quota.
- The layout and overlay preferences stay in `localStorage` (a few bytes,
  read synchronously before the first paint).
- An open tab closes its database connection when a newer version of the
  app upgrades it (`onversionchange`), instead of blocking the upgrade.

## Consequences

- Projects of hundreds of MB can be kept, up to the browser's quota for the
  origin (a share of the disk). Browsers may still evict the data of a site
  under storage pressure; `navigator.storage.persist()` is not requested,
  which would prompt in some browsers.
- Restoring the project at start-up is asynchronous; `has()` answers
  whether a project is saved without reading its files.
- Two tabs of the app share the one record: the last save wins, as with
  `localStorage` before.
- A project with no file left is not saved: a reload brings back the last
  saved files.
- A browser without IndexedDB (some private modes) shows the warning and
  the *Not saved* mark on the first save; the app works otherwise.
- The e2e test saves a 12 MB project and reloads it, forces a quota error,
  delays and fails the restore, and migrates a legacy entry.
