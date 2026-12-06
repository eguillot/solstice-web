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

## Style

- English everywhere: code, comments, UI strings, docs, commits.
- Prettier + ESLint (`npm run format`); `.editorconfig` for other files.
- Shell scripts are POSIX `sh` (`set -eu`), checked with `shellcheck` when
  available.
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
