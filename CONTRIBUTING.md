# Contributing

Thanks for helping! This project wraps upstream Solstice; physics or solver
issues belong to [meso-star/solstice](https://gitlab.com/meso-star/solstice).
Issues about the WebAssembly build, the web app or the parsers belong here.

## Setup

See the [README](README.md#quick-start). In short:

```sh
./wasm/build.sh                 # once, then after any change in wasm/
cd web && npm install && npm run dev
```

## Workflow

1. Branch from `main`: `feat/…`, `fix/…`, `docs/…`, `build/…`.
2. Keep changes focused; follow [AGENTS.md](AGENTS.md) rules (they apply to
   humans too).
3. Run the checks:

   ```sh
   cd web && npm run lint && npm test && npm run build && npm run test:e2e
   ./tests/reference.sh          # when wasm/ changed
   ```

4. Update docs: `docs/ARCHITECTURE.md`, `docs/WASM_BUILD.md`,
   `docs/solstice-outputs.md`, `docs/ROADMAP.md` box, `CHANGELOG.md`
   (*Unreleased* section), an ADR in `docs/decisions/` for a structural choice
   or a new dependency.
5. Commit with [Conventional Commits](https://www.conventionalcommits.org/):
   `feat(viewer): colour primaries by efficiency`,
   `build(wasm): bump solstice to 0.12`, `fix(parsers): …`.
6. Open a pull request using the template.

## Releasing

Versions follow [SemVer](https://semver.org/), as `X.Y.Z` only (the
Release workflow refuses a pre-release); the CHANGELOG follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

1. In a pull request, move the *Unreleased* entries of `CHANGELOG.md` under
   `## [X.Y.Z] — YYYY-MM-DD`, update the compare links at the end of the
   file, set the version with `cd web && npm version X.Y.Z
   --no-git-tag-version`, and update `version` and `date-released` in
   `CITATION.cff`.
2. Once it is merged, run the **Release** workflow (*Actions → Release → Run
   workflow*) with the version and `main`. It checks that the tag does not
   exist and that `web/package.json` (and `CITATION.cff`) hold that version, tags the commit
   (`vX.Y.Z`) and publishes a GitHub release whose notes are the CHANGELOG
   section (`scripts/release-notes.sh`). An older version can be tagged
   afterwards by giving its full commit SHA as the ref; it does not become
   *Latest*.
3. Run **Build and deploy** again on `main` (*Actions → Build and deploy →
   Run workflow*): the site built by the merge came before the tag, and
   shows `X.Y.Z+?` until then.

Without GitHub: `git tag -a vX.Y.Z && git push origin vX.Y.Z`, and
`scripts/release-notes.sh X.Y.Z` prints the notes.

## Style

- English everywhere: code, comments, UI strings, docs, commits.
- Prettier + ESLint (`npm run format`); `.editorconfig` for other files.
  `npm run lint` also covers the Node.js scripts outside `web/`
  (`tests/*.mjs`, `wasm/solstice-node.mjs`, root `eslint.config.js`).
- Shell scripts are POSIX `sh` (`set -eu`), checked with `shellcheck`, in
  CI too.
- Dependabot proposes updates of the GitHub Actions (pinned by commit) and
  of the npm packages, grouped, weekly. The WebAssembly sources are
  upgraded by hand (`docs/WASM_BUILD.md`).
- `web/tests/fixtures/` and `wasm/patches/` are byte-exact: never reformat.

## Tests

| Change | Test to add |
| --- | --- |
| parser / output format | fixture produced by the wasm build + `web/tests/parsers.test.js` case |
| UI flow | step in `web/tests/e2e/smoke.mjs` |
| wasm build | `tests/reference.sh` must stay green; describe manual checks in the PR |

Regenerate a fixture with the CLI wrapper, from `web/src/examples/`:

```sh
node ../../../wasm/solstice-node.mjs -t 1 -D 180,45 -D 90,60 -n 500 \
  -R heliostat-field_receiver.yaml -o ../../tests/fixtures/simulation.txt -f heliostat-field.yaml
```

## License

By contributing you agree that your contributions are licensed under the GNU
GPL v3 or later, like the rest of the repository.
