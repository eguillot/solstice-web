# wasm/

WebAssembly build of Solstice and its dependency chain.

| File | Purpose |
| --- | --- |
| `build.sh` | fetch pinned sources, apply patches, build static libraries, link `solstice.mjs` + `solstice.wasm` (default output: `web/public/solstice/`) |
| `patches/` | portability patches, `<source-dir>.patch`, applied after fetch |
| `solstice-node.mjs` | run the module as a CLI with Node.js (host file system mounted) |
| `.work/` | git-ignored work tree: sources, build trees, install prefix, emsdk |

```sh
./wasm/build.sh
node wasm/solstice-node.mjs --version
```

Details: [docs/WASM_BUILD.md](../docs/WASM_BUILD.md).
