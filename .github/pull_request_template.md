## What

<!-- What this PR changes and why. Link issues. -->

## How to check

<!-- Steps, example project or command to try. Screenshot for UI changes. -->

## Checklist

- [ ] `cd web && npm run lint && npm test && npm run build && npm run test:e2e` pass
- [ ] `wasm/` changed → `./wasm/build.sh && ./tests/reference.sh` pass
- [ ] Parsers changed → fixture-based test added, `docs/solstice-outputs.md` updated
- [ ] Docs updated (`ARCHITECTURE.md`, `WASM_BUILD.md`, `ROADMAP.md` box, `OPEN_QUESTIONS.md`, ADR if new dependency)
- [ ] `CHANGELOG.md` *Unreleased* entry
