---
name: release
description: Cut a version of solstice-web — move the Unreleased CHANGELOG entries into a version section, set the package version, and have the owner run the Release workflow that tags the commit and publishes the GitHub release.
---

# Cutting a release

Versions are SemVer, `X.Y.Z` only (the Release workflow refuses a
pre-release): a new feature or behaviour bumps the minor version while the
project is 0.x, a fix alone bumps the patch.

## In a pull request

1. `CHANGELOG.md`: put a `## [X.Y.Z] — YYYY-MM-DD` heading under
   `## [Unreleased]`, so the existing entries move to the version and
   *Unreleased* is left empty. At the end of the file, point `[Unreleased]`
   at `compare/vX.Y.Z...HEAD` and add
   `[X.Y.Z]: …/compare/v<previous>...vX.Y.Z`.
2. `cd web && npm version X.Y.Z --no-git-tag-version` (package.json and the
   lock file), and `version: X.Y.Z` / `date-released: YYYY-MM-DD` in
   `CITATION.cff` (the Release workflow checks both).
3. If the interface changed since the last screenshots, take those of the
   guide again: `cd web && npm run build && npm run screenshots`, on a
   commit without local changes. Look at each image before committing it.
4. Check the notes: `scripts/release-notes.sh X.Y.Z` prints the section and
   fails if it is missing or empty.
5. Commit as `chore: release X.Y.Z`.

## After the merge

Tags and releases are created by the **Release** workflow
(`.github/workflows/release.yml`, *Actions → Release → Run workflow*, inputs
`version` and `ref`), not by hand and not by an agent session, which may not
be allowed to push tags. Ask the owner to run it. The workflow refuses an
existing tag or a `web/package.json` version that differs from the input.

Then ask them to run **Build and deploy** on `main` (*Actions → Build and
deploy → Run workflow*): the site built by the merge came before the tag,
and shows `X.Y.Z+?` until then. Check the version that the site shows.

An older version is tagged with its full commit SHA as `ref`; the workflow
marks a release *Latest* only when it is the highest version.
