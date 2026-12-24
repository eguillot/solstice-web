# WebAssembly build

`wasm/build.sh` builds Solstice and its dependency chain with Emscripten and
writes `web/public/solstice/solstice.mjs` and `solstice.wasm`.

```sh
./wasm/build.sh [output-dir]
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `EMSDK` | (unset) | use an installed, activated emsdk, as it is (`SOURCES` then says `emsdk external <version>`); otherwise the emsdk repository at `EMSDK_COMMIT` installs SDK 7.0.3 in `wasm/.work/emsdk`, and the build stops if `emcc` reports another version |
| `WORK` | `wasm/.work` | sources, build trees, install prefix |
| `JOBS` | `nproc` | parallel make jobs |

The script is incremental: each source tree records the fetched revision
(`.fetched`) and a successful build (`.built`). Delete `wasm/.work/src/<dir>`
to rebuild one library, or `wasm/.work` to start over. Solstice itself is
always re-made (cheap) and the module is always re-linked.

## Dependency chain

The revisions mirror the native release build of
[eguillot/solstice-scripts](https://github.com/eguillot/solstice-scripts),
`solstice-build/Dockerfile-resolute`: Star-Build `583cb3f` with the *jdpipe*
forks of solstice, solstice-anim, solstice-solver and libyaml.

Every source is pinned by its full commit id in `build.sh` (AUD-05): a tag
can be moved upstream, a commit id is the hash of the tree it names, so it
also serves as a checksum. The table gives the short commit and, in
parentheses, the tag it was taken from. The emsdk repository is pinned too
(`EMSDK_COMMIT`), as its HEAD decides what `emsdk install 7.0.3` fetches.
`build.sh` writes the revisions it built from to `SOURCES`, next to
`solstice.wasm` (`<dir> <url> <commit> [<tag>]`, then emsdk).

**The jdpipe line of Solstice.** The engine is built from
`gitlab.com/jdpipe/solstice` `f5ee7a7`, which is Solstice 0.11 (the
`meso-star/solstice` tag `0.11`) plus six commits: target-aligned tracking,
the elliptic paraboloid and the generic quadric `z = f(x, y)` (`quadricxy`)
shapes, and their documentation. A scene written for Solstice 0.11 runs
unchanged; scenes that use those three additions do not run with
`meso-star` 0.11. It is the line of the native release build above; moving
to `meso-star/solstice` would drop those features; that review goes
with *Track upstream Solstice releases* ([ROADMAP.md](ROADMAP.md), M4).

| Directory | Source | Revision | Build | Notes |
| --- | --- | --- | --- | --- |
| `rsys` | gitlab.com/vaplv/rsys | `fd5bc05` (`0.15`) | POSIX make | |
| `random123` | gitlab.com/meso-star/random123 | `726a093` (`v1.14.0`) | headers | patch: accept `__wasm__` |
| `star-sp` | gitlab.com/meso-star/star-sp | `1137cd5` (`0.15`) | POSIX make, C++ | `AES_CFLAGS=` (no AES-NI); patch: URNG types |
| `embree` | github.com/embree/embree | `ff93817` (`v4.4.0`) | CMake | see below; patch: libc++ includes |
| `star-3d` | gitlab.com/meso-star/star-3d | `4ded594` (`0.10.1`) | POSIX make | symbol renames |
| `star-3dut` | gitlab.com/meso-star/star-3dut | `3e2a892` (`0.4`) | POSIX make | symbol rename |
| `star-stl` | gitlab.com/meso-star/star-stl | `f975c37` (`0.7`) | POSIX make | |
| `clipper2` | github.com/AngusJohnson/Clipper2 | `49b97f7` (`Clipper2_1.1.1`) | CMake, static | Star-Build fixes + `<iterator>` |
| `polygon` | gitlab.com/vaplv/polygon | `43c254b` (`0.2`) | POSIX make | |
| `star-cpr` | gitlab.com/meso-star/star-cpr | `08bc3ab` (`0.5`) | POSIX make, C++ | |
| `star-sf` | gitlab.com/meso-star/star-sf | `26b7724` (`0.10`) | POSIX make | scalar code path (no rsimd) |
| `star-cem` | gitlab.com/meso-star/star-cem | `4063e99` (`0.1`) | POSIX make | |
| `ssol` | gitlab.com/jdpipe/solstice-solver | `24639a4` | POSIX make, OpenMP | `-Dinline=__inline`, symbol renames |
| `sanim` | gitlab.com/jdpipe/solstice-anim | `78ac19f` | POSIX make | |
| `solstice` | gitlab.com/jdpipe/solstice | `f5ee7a7` | POSIX make, OpenMP | objects only, linked by `build.sh` |
| `libyaml` | github.com/jdpipe/libyaml | `a6cc7b5` | autotools (`emconfigure`) | |

### |Méso|Star> POSIX Makefiles

All Star-Engine projects share the same `config.mk` conventions, so they are
built by one helper, `mkmeso`, which overrides:

- `CC=emcc CXX=em++ AR=emar RANLIB=emranlib`,
- `LD=wasm-ld` for the `ld -r` step that merges objects into `lib<name>.o`,
- `OBJCOPY=true`: `llvm-objcopy` cannot `--localize-hidden` WebAssembly objects
  (see *Symbol clashes*),
- `LIB_TYPE=STATIC BUILD_TYPE=RELEASE`,
- `CFLAGS_HARDENED=-pthread …` (replaces the native hardening flags, which
  target x86 and ELF), `LDFLAGS_HARDENED=` (empty).

Everything is compiled with `-pthread`: WebAssembly objects with and without
shared memory cannot be linked together.

### Embree 4.4

Embree has upstream Emscripten support: with `EMSCRIPTEN` it forces
`-pthread -msimd128 -fexceptions` and `EMBREE_MAX_ISA=SSE2`, the SSE2
intrinsics being translated to WebAssembly SIMD128 by Emscripten's
`<emmintrin.h>`. Options match Star-Build's `embree4.mk`, plus:

- `EMBREE_TASKING_SYSTEM=INTERNAL` (no TBB),
- `EMBREE_STATIC_LIB=ON`,
- `FLAGS_SSE2="-msse -msse2"`: Embree's default adds `-mno-sse4.2`, which
  recent clang rejects for wasm32.

`embree.patch` adds `<type_traits>`, `<exception>` and `<iterator>` to
`common/sys/platform.h`: recent libc++ no longer provides them transitively.

The `embree4.pc` file is written by `build.sh` and lists the internal static
archives (`sys`, `math`, `simd`, `lexers`, `tasking`) with
`-DEMBREE_STATIC_LIB`.

### OpenMP

Emscripten 7 ships a port of LLVM's libomp (`system/lib/openmp`), linked when
`-fopenmp` is passed. Solstice-Solver's `#pragma omp parallel for` loops
therefore run on real threads. Emscripten's `omp.h` uses `inline`, unknown to
`-std=c89`: Solstice and Solstice-Solver are compiled with `-Dinline=__inline`.

### Symbol clashes

The native static libraries hide their internal symbols with
`objcopy --localize-hidden`. That does not work on WebAssembly objects, so
internal functions with the same name in two libraries collide, and wasm-ld
may silently pick the wrong one (a *signature mismatch* warning at best).
The clashes are renamed at compile time:

| Symbol | Libraries | Rename |
| --- | --- | --- |
| `mesh_create` | star-3d, star-3dut | `s3dut_mesh_create__` in star-3dut |
| `log_error`, `log_warning` | star-3d, solstice-solver | `s3d_…__`, `ssol_…__` |

`build.sh` lists every global symbol defined by the archives and **fails** if
one is defined twice, so a future clash cannot go unnoticed (ADR 0006).
`libClipper2Z.a` is removed after install: it defines the same symbols as
`libClipper2.a` and is not used.

### Link

`ssol.pc` omits its `star-cem` dependency upstream: `-lscem` is added
explicitly. See [ARCHITECTURE.md](ARCHITECTURE.md) for the Emscripten link
settings.

## Patches

`wasm/patches/<dir>.patch` is applied with `git apply` right after the sources
of `<dir>` are fetched. Patches are for portability only: results must
match native Solstice, even where upstream is wrong (`-A meeus`,
OPEN_QUESTIONS Q8, is to be reported upstream, not patched).

| Patch | Why |
| --- | --- |
| `random123.patch` | the architecture whitelist in `features/gccfeatures.h` rejects wasm |
| `star-sp.patch` | `rng_cxx` declared `uint64_t operator()` with a narrower `result_type`; libc++ rejects such URNGs |
| `embree.patch` | missing standard includes with recent libc++ |
| `clipper2.patch` | Star-Build's fixes (version, install destination, `<cstdint>`) + `<iterator>` |

To create or update a patch: edit the tree in `wasm/.work/src/<dir>`, then
`git -C wasm/.work/src/<dir> diff > wasm/patches/<dir>.patch`. A local
`wasm/.work` applies patches only when it fetches a tree: delete
`wasm/.work/src/<dir>/.fetched` and `.built` (then `git checkout .` there) to
rebuild with a new patch.

## Upgrading Solstice or a dependency

1. Change the commit in the `fetch` line of `build.sh` (full 40-character id;
   the tag it comes from, if any, as the last field). `build.sh` refuses a
   tag or a short id.
2. Run `./wasm/build.sh`; the tree is re-fetched because `.fetched` differs.
   If a patch no longer applies, update or drop it.
3. Run `./tests/reference.sh` and `cd web && npm run test:e2e`.
4. Check the output formats did not change (`docs/solstice-outputs.md`), else
   update the parsers, fixtures (`web/tests/fixtures/`) and tests.
5. Update this file's table and `CHANGELOG.md`. The versions the app shows
   follow by themselves (`web/build-info.mjs` reads them from the sources).

The CI installs the toolchain through `build.sh`, like a local build (no
separate emsdk action), and caches `wasm/.work`, emsdk included, keyed on the
hash of `build.sh` and the patches, so any such change rebuilds from scratch.
The build tools (autoconf, cmake, …) are installed only then. Two jobs
restore that cache and link the module each: `reference` (shell scripts,
`tests/reference.sh`) and `build` (lint, unit tests, application,
end-to-end test), side by side; the deployment needs both. Its actions are
pinned by commit, the version tag as a comment.

## Upgrading Emscripten

Change `EMSDK_COMMIT` and `EMSDK_VERSION` in `build.sh` (the CI takes the
toolchain from there). Emscripten ≥ 7 is required for libomp. Check
the warnings of the link step and the thread scaling
(`node wasm/solstice-node.mjs -t 1` vs `-t 4` on a large `-n`).

## Debugging tips

- `node wasm/solstice-node.mjs …` runs the exact browser module with the host
  file system mounted: reproduce any browser issue there first.
- Build a debug module: replace `-O3` by `-O1 -g -sASSERTIONS=2` in the link
  step (and `BUILD_TYPE=DEBUG` for the libraries you investigate).
- A hang at start-up in the browser usually means the thread pool is
  exhausted while a thread blocks: keep `PROXY_TO_PTHREAD`.
- *function signature mismatch* warnings at link time mean a symbol clash.
- With `PROXY_TO_PTHREAD`, Solstice runs on a pthread and every stdout line
  is proxied to the main thread of the worker: large outputs on stdout are
  slow (an 8 MB geometry dump: 36 s against 1.5 s with `-o`). The app writes
  results with `-o` and only streams the short log lines.
