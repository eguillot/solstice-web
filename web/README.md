# web/

Static web application running the WebAssembly build of Solstice
(Vite, vanilla JavaScript, three.js).

- `index.html`, `src/`: the page and its modules, one row each in the
  [module map](../docs/ARCHITECTURE.md#module-map)
- `src/examples/`: bundled example projects
- `public/coi-serviceworker.js`: COOP/COEP headers on static hosts
- `public/solstice/`: build output of `../wasm/build.sh` (git-ignored)
- `tests/`: unit tests (`node --test`), fixtures, `e2e/` Playwright smoke test

```sh
npm install
npm run dev        # http://localhost:5173
npm test
npm run lint
npm run build
npm run test:e2e
```

Architecture: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md).
