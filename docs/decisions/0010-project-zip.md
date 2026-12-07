# 0010 — Save and open a whole project as a zip file

- Status: accepted
- Date: 2026-12-07

## Context

A project is several files (scene, receivers, STL meshes, spectra) plus the
roles of two of them and the run options. *Download* saves one file at a
time; a share link (ADR 0007) holds a whole project but is capped at about
2 MB, and a link is not a file to archive next to results or attach to a
report. Users also keep Solstice projects as folders, often zipped.

## Decision

- *Save .zip* downloads the project as a standard ZIP file: every project
  file at its relative path, plus `solstice-web-project.json`, the manifest:
  `{ v: 1, scene, receivers, active, options }`, the fields of a share link
  without the files, with its own version (`MANIFEST_VERSION`), so that the
  two formats can evolve independently. The zip opens with any archiver, and
  the project runs natively from the unzipped folder
  (`solstice -R <receivers> <scene>` with the options).
- *Import* of a `.zip` (or of a file without extension that starts with the
  ZIP signature) opens it as the project, after confirmation if one is open.
  Without a manifest (a zipped folder of Solstice files), the roles are
  guessed: a YAML file whose name holds *receiver* is the receivers file,
  another one the scene; the run options stay as they are and a warning
  says so. A single top folder, `__MACOSX/`, `.DS_Store`, `Thumbs.db` and
  `desktop.ini` are removed.
- ZIP writing and reading are in the app (`zip.js`, about 200 lines): the
  browsers' `CompressionStream('deflate-raw')`, as for share links, and a
  CRC-32. **No new dependency.** Stored and deflated entries, UTF-8 names;
  ZIP64, encryption and other methods are refused with a clear message.
- Opening a project (zip, share link, saved project) resets every run option
  to its default before applying the saved ones, empty strings included: no
  option is left over from the project open before.
- Safety, as for share links: every entry path is checked before anything
  else (relative, no empty, `.` or `..` component, no backslash), duplicate
  names are refused, offsets, CRCs and sizes are checked, the total
  uncompressed size is capped at 256 MB, file maps have no prototype.

## Consequences

- Projects of any size the browser can hold (up to the 4 GB of a ZIP
  without ZIP64) can be saved and reopened, unlike share links.
- The manifest is a format to keep readable: a change of its fields means a
  new `v`, as for share links.
- Names without the UTF-8 flag (old Windows archivers, code page 437) are
  decoded as UTF-8: accented names from such archives may come out garbled.
- The ZIP code is checked against Info-ZIP (`unzip -t`), Python's `zipfile`
  and a fixture made by Info-ZIP `zip`; other archivers' extras (timestamps,
  Unix attributes) are ignored on reading.
