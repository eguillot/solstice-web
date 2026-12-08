#!/bin/sh
# Build Solstice (|Méso|Star>) and its whole dependency chain to WebAssembly.
#
# Usage: wasm/build.sh [output-dir]      (default: web/public/solstice)
#
# The dependency graph and the source revisions mirror the native release
# build (eguillot/solstice-scripts, solstice-build/Dockerfile-resolute, i.e.
# Star-Build 583cb3f with the jdpipe forks of solstice, solstice-anim,
# solstice-solver and libyaml). Every library is compiled with Emscripten as a
# static archive and linked into a single solstice.wasm module that runs in a
# Web Worker:
#   - Embree 4.4 is built with its upstream Emscripten support (SSE2 code paths
#     mapped onto WebAssembly SIMD128, internal tasking system on pthreads);
#   - OpenMP is provided by the libomp port shipped with Emscripten >= 7, so the
#     Monte Carlo integration runs on several threads (SharedArrayBuffer, hence
#     cross-origin isolation, is required in the browser);
#   - mimalloc replaces dlmalloc, whose global lock serializes the threads.
#
# Environment variables:
#   JOBS          parallel make jobs (default: nproc)
#   EMSDK         use an existing, activated emsdk instead of installing one
#   WORK          work directory for sources and the install prefix
#                 (default: wasm/.work)
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
WASM="${ROOT}/wasm"
OUT=${1:-"${ROOT}/web/public/solstice"}
WORK=${WORK:-"${WASM}/.work"}
JOBS=${JOBS:-$(nproc 2>/dev/null || echo 4)}
SRC="${WORK}/src"
PREFIX="${WORK}/prefix"

EMSDK_VERSION=7.0.3
# The emsdk repository (the installer, its list of SDK releases) at a fixed
# commit: its HEAD could change what "install 7.0.3" fetches.
EMSDK_COMMIT=6f5f24bb9f054458008a460357f4c012f5808513

mkdir -p "${SRC}" "${PREFIX}/lib/pkgconfig" "${PREFIX}/include" "${OUT}"

################################################################################
# Toolchain
################################################################################
# An emsdk given from outside (EMSDK) is used as it is: SOURCES then says so
# instead of naming EMSDK_COMMIT, and EMSDK_VERSION gives its real version.
EMSDK_EXTERNAL=${EMSDK:+yes}
if [ -z "${EMSDK:-}" ]; then
  if [ "$(git -C "${WORK}/emsdk" rev-parse HEAD 2>/dev/null)" != "${EMSDK_COMMIT}" ]; then
    rm -rf "${WORK}/emsdk"
    git init -q "${WORK}/emsdk"
    git -C "${WORK}/emsdk" fetch -q --depth 1 \
      https://github.com/emscripten-core/emsdk.git "${EMSDK_COMMIT}"
    git -C "${WORK}/emsdk" -c advice.detachedHead=false checkout -q FETCH_HEAD
  fi
  "${WORK}/emsdk/emsdk" install "${EMSDK_VERSION}"
  "${WORK}/emsdk/emsdk" activate "${EMSDK_VERSION}"
  EMSDK="${WORK}/emsdk"
fi
# emsdk_env.sh relies on bash features to locate itself: set the environment
# up explicitly so that this script stays POSIX sh.
export EMSDK
export EM_CONFIG="${EMSDK}/.emscripten"
PATH="${EMSDK}/upstream/emscripten:${EMSDK}:${PATH}"
NODE_DIR=$(find "${EMSDK}/node" -maxdepth 1 -mindepth 1 -type d 2>/dev/null | head -n 1)
[ -n "${NODE_DIR}" ] && PATH="${NODE_DIR}/bin:${PATH}"
export PATH
emcc --version | head -n 1
# "emcc (Emscripten gcc/clang-like replacement …) 7.0.3 (<hash>)"
EMCC_VERSION=$(emcc --version | sed -n '1s/^emcc ([^)]*) \([0-9][0-9.]*\).*/\1/p')
EMCC_VERSION=${EMCC_VERSION:-unknown} # another format: visible in SOURCES
if [ -z "${EMSDK_EXTERNAL}" ] && [ "${EMCC_VERSION}" != "${EMSDK_VERSION}" ]; then
  echo "emcc ${EMCC_VERSION} is not the pinned ${EMSDK_VERSION}" >&2
  exit 1
fi

export PKG_CONFIG_PATH="${PREFIX}/lib/pkgconfig"
export PKG_CONFIG_LIBDIR="${PREFIX}/lib/pkgconfig"
WASM_LD="${EMSDK}/upstream/bin/wasm-ld"

################################################################################
# Sources: <dir> <git url> <commit> [<tag it was taken from>]
################################################################################
# Every source is pinned by commit (rule 2): a tag can be moved upstream, a
# commit id is the hash of the tree it names. The tag, when there is one, is
# kept for the reader and recorded in SOURCES next to the module.
SOURCES=''
fetch() {
  dir="${SRC}/$1"; url=$2; rev=$3; tag=${4:-}
  case "${rev}" in
    *[!0-9a-f]*|'') echo "fetch $1: ${rev} is not a commit id" >&2; exit 1 ;;
  esac
  [ "${#rev}" -eq 40 ] || { echo "fetch $1: ${rev} is not a full commit id" >&2; exit 1; }
  SOURCES="${SOURCES}$1 ${url} ${rev}${tag:+ ${tag}}
"
  if [ -f "${dir}/.fetched" ] && [ "$(cat "${dir}/.fetched")" = "${rev}" ]; then
    return 0
  fi
  rm -rf "${dir}"
  git init -q "${dir}"
  git -C "${dir}" fetch -q --depth 1 "${url}" "${rev}"
  git -C "${dir}" -c advice.detachedHead=false checkout -q FETCH_HEAD
  if [ -f "${WASM}/patches/$1.patch" ]; then
    git -C "${dir}" apply "${WASM}/patches/$1.patch"
  fi
  echo "${rev}" > "${dir}/.fetched"
}

MS=https://gitlab.com/meso-star
VAPLV=https://gitlab.com/vaplv
JDPIPE=https://gitlab.com/jdpipe

GITHUB=https://github.com

fetch rsys      ${VAPLV}/rsys.git             fd5bc0562375d30b9aed1240db3daf21a88c8223 0.15
fetch random123 ${MS}/random123.git           726a093cd9a73f3ec3c8d7a70ff10ed8efec8d13 v1.14.0
fetch star-sp   ${MS}/star-sp.git             1137cd50d8ff5bc38cba497529182ec3fe80059f 0.15
fetch embree    ${GITHUB}/embree/embree.git   ff9381774dc99fea81a932ad276677aad6a3d4dd v4.4.0
fetch star-3d   ${MS}/star-3d.git             4ded5947f4ad186a35c006be02249d380d08efe2 0.10.1
fetch star-3dut ${MS}/star-3dut.git           3e2a892220a1ddfa53406677eb9f9b0c21c7386e 0.4
fetch star-stl  ${MS}/star-stl.git            f975c37d1a26b4c05e98d6243d20b2d48bf7e5a7 0.7
fetch clipper2  ${GITHUB}/AngusJohnson/Clipper2.git 49b97f74d063b9f5487475689fca669b23117408 Clipper2_1.1.1
fetch polygon   ${VAPLV}/polygon.git          43c254bc5602ee50e8d4bd36528fd94b56b9ad07 0.2
fetch star-cpr  ${MS}/star-cpr.git            08bc3abb01459e71bb29b058df4a99de63227b2c 0.5
fetch star-sf   ${MS}/star-sf.git             26b77240c345a800963ef7b1c6ef8bbde4fde688 0.10
fetch star-cem  ${MS}/star-cem.git            4063e991dac98879f7af669cac8807a266cfb914 0.1
fetch ssol      ${JDPIPE}/solstice-solver.git 24639a4358e6d770d0a87b9828b0267bb2f47af1
fetch sanim     ${JDPIPE}/solstice-anim.git   78ac19fc612e7f5828f874423c85e6ba2ca5fcbf
fetch solstice  ${JDPIPE}/solstice.git        f5ee7a794421527710775d0c7c16ff1baf3f157e
fetch libyaml   ${GITHUB}/jdpipe/libyaml.git  a6cc7b5b32aebeb6730c54dfd027b27d34700443

################################################################################
# Helpers
################################################################################
# Build and install a |Méso|Star> POSIX-make project as a static library.
# The native Makefiles merge the objects with "ld -r" and then hide the
# internal symbols with "objcopy --localize-hidden". llvm-objcopy cannot do
# the latter on WebAssembly objects, so the few internal symbols that clash
# between libraries are renamed at compile time instead (see below and the
# duplicate symbol check at the end of this script).
mkmeso() {
  dir=$1; shift
  extra_cflags=$1; shift
  make -C "${SRC}/${dir}" -j"${JOBS}" \
    CC=emcc CXX=em++ AR=emar RANLIB=emranlib LD="${WASM_LD}" OBJCOPY=true \
    PREFIX="${PREFIX}" LIB_TYPE=STATIC BUILD_TYPE=RELEASE \
    CFLAGS_HARDENED="-pthread ${extra_cflags}" LDFLAGS_HARDENED= \
    "$@" install
}

done_mark() { [ -f "${SRC}/$1/.built" ]; }
mark_done() { touch "${SRC}/$1/.built"; }

step() { printf '\n==> %s\n' "$1"; }

################################################################################
# Dependencies
################################################################################
step rsys
done_mark rsys || { mkmeso rsys "" LIBS=-lm; mark_done rsys; }

step random123
cp -R "${SRC}/random123/include/Random123" "${PREFIX}/include/"
cat > "${PREFIX}/lib/pkgconfig/random123.pc" <<EOF
prefix=${PREFIX}
includedir=\${prefix}/include

Name: Random123
Description: Counter-Based Random Number Generators
Version: 1.14.0

Cflags: -I\${includedir}
EOF

step star-sp
# No AES-NI in WebAssembly: disable the Random123 AES generator.
done_mark star-sp || { mkmeso star-sp "" AES_CFLAGS= LIBS=-lm; mark_done star-sp; }

step embree
if ! done_mark embree; then
  mkdir -p "${SRC}/embree/build-wasm"
  (cd "${SRC}/embree/build-wasm" && emcmake cmake .. \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="${PREFIX}" \
    -DCMAKE_INSTALL_LIBDIR=lib \
    -DFLAGS_SSE2="-msse -msse2" \
    -DEMBREE_STATIC_LIB=ON \
    -DEMBREE_TASKING_SYSTEM=INTERNAL \
    -DEMBREE_ISPC_SUPPORT=OFF \
    -DEMBREE_TUTORIALS=OFF \
    -DEMBREE_ZIP_MODE=OFF \
    -DEMBREE_INSTALL_DEPENDENCIES=OFF \
    -DEMBREE_BACKFACE_CULLING=OFF \
    -DEMBREE_COMPACT_POLYS=OFF \
    -DEMBREE_DISC_POINT_SELF_INTERSECTION_AVOIDANCE=OFF \
    -DEMBREE_FILTER_FUNCTION=ON \
    -DEMBREE_GEOMETRY_CURVE=OFF \
    -DEMBREE_GEOMETRY_GRID=OFF \
    -DEMBREE_GEOMETRY_INSTANCE=ON \
    -DEMBREE_GEOMETRY_POINT=OFF \
    -DEMBREE_GEOMETRY_QUAD=ON \
    -DEMBREE_GEOMETRY_SUBDIVISION=OFF \
    -DEMBREE_GEOMETRY_TRIANGLE=ON \
    -DEMBREE_GEOMETRY_USER=ON \
    -DEMBREE_RAY_PACKETS=OFF \
    -DEMBREE_STACK_PROTECTOR=OFF \
    -DEMBREE_STAT_COUNTERS=OFF \
    && make -j"${JOBS}" && make install)
  mark_done embree
fi
cat > "${PREFIX}/lib/pkgconfig/embree4.pc" <<EOF
prefix=${PREFIX}
includedir=\${prefix}/include
libdir=\${prefix}/lib

Name: embree4
Description: Embree ray tracing kernels
Version: 4.4.0
Libs: -L\${libdir} -lembree4 -lsys -lmath -lsimd -llexers -ltasking
Cflags: -I\${includedir} -DEMBREE_STATIC_LIB
EOF

step star-3d
# log_error/log_warning are also defined by solstice-solver.
done_mark star-3d || {
  mkmeso star-3d "-Dlog_error=s3d_log_error__ -Dlog_warning=s3d_log_warning__" LIBS=-lm
  mark_done star-3d; }

step star-3dut
# mesh_create is also defined by star-3d.
done_mark star-3dut || {
  mkmeso star-3dut "-Dmesh_create=s3dut_mesh_create__" LIBS=-lm
  mark_done star-3dut; }

step star-stl
done_mark star-stl || { mkmeso star-stl "" LIBS=-lm; mark_done star-stl; }

step clipper2
if ! done_mark clipper2; then
  mkdir -p "${SRC}/clipper2/CPP/build-wasm"
  (cd "${SRC}/clipper2/CPP/build-wasm" && emcmake cmake .. \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="${PREFIX}" \
    -DCMAKE_INSTALL_LIBDIR=lib \
    -DCMAKE_CXX_FLAGS=-pthread \
    -DCLIPPER2_TESTS=0 -DCLIPPER2_UTILS=0 -DCLIPPER2_EXAMPLES=0 \
    -DBUILD_SHARED_LIBS=0 \
    && make -j"${JOBS}" install)
  # Only the 64-bit integer variant is used; its Z twin defines the same
  # symbols.
  rm -f "${PREFIX}/lib/libClipper2Z.a" "${PREFIX}/lib/pkgconfig/Clipper2Z.pc"
  mark_done clipper2
fi

step polygon
done_mark polygon || { mkmeso polygon "" LIBS=-lm; mark_done polygon; }

step star-cpr
done_mark star-cpr || { mkmeso star-cpr "" LIBS=-lm; mark_done star-cpr; }

step star-sf
done_mark star-sf || { mkmeso star-sf "" LIBS=-lm; mark_done star-sf; }

step star-cem
done_mark star-cem || { mkmeso star-cem "" LIBS=-lm; mark_done star-cem; }

step solstice-solver
# Emscripten's omp.h uses "inline", which -std=c89 does not know.
done_mark ssol || {
  mkmeso ssol "-Dinline=__inline -Dlog_error=ssol_log_error__ -Dlog_warning=ssol_log_warning__"
  mark_done ssol; }

step solstice-anim
done_mark sanim || { mkmeso sanim "" LIBS=-lm; mark_done sanim; }

step libyaml
if ! done_mark libyaml; then
  (cd "${SRC}/libyaml" && ./bootstrap \
    && emconfigure ./configure --prefix="${PREFIX}" \
         --disable-shared --enable-static CFLAGS="-O2 -pthread" \
    && emmake make -j"${JOBS}" -C src \
    && emmake make -C src install \
    && emmake make -C include install \
    && emmake make install-pkgconfigDATA)
  mark_done libyaml
fi

################################################################################
# Solstice
################################################################################
step solstice
make -C "${SRC}/solstice" -j"${JOBS}" \
  CC=emcc AR=emar RANLIB=emranlib LD="${WASM_LD}" OBJCOPY=true \
  PREFIX="${PREFIX}" LIB_TYPE=STATIC BUILD_TYPE=RELEASE \
  CFLAGS_HARDENED="-pthread -Dinline=__inline" LDFLAGS_HARDENED= \
  libscore libsrcv libsprs src/main.o

# Fail loudly if two libraries still define the same symbol: wasm-ld would
# silently resolve the clash to one of them.
step "duplicate symbol check"
for lib in "${PREFIX}"/lib/*.a "${SRC}"/solstice/src/*.a; do
  "${EMSDK}/upstream/bin/llvm-nm" --defined-only -g "${lib}" 2>/dev/null \
    | awk -v lib="${lib##*/}" 'NF==3 && $2 ~ /[TDBR]/ {print $3, lib}'
done | sort -u | awk '{print $1}' | sort | uniq -d > "${WORK}/duplicates.txt"
if [ -s "${WORK}/duplicates.txt" ]; then
  echo "Symbols defined in several libraries:" >&2
  cat "${WORK}/duplicates.txt" >&2
  exit 1
fi

step "link solstice.wasm"
# ssol.pc omits its star-cem dependency: link it explicitly.
# shellcheck disable=SC2046
em++ -O3 -pthread -fopenmp -fexceptions \
  "${SRC}/solstice/src/main.o" \
  -L"${SRC}/solstice/src" -lscore -lsprs -lsrcv \
  $(pkg-config --static --libs rsys s3dut star-sp sstl yaml-0.1 ssol sanim) \
  -lscem \
  -sMALLOC=mimalloc \
  -sINITIAL_MEMORY=128MB \
  -sALLOW_MEMORY_GROWTH=1 \
  -sMAXIMUM_MEMORY=4GB \
  -sSTACK_SIZE=8MB \
  -sDEFAULT_PTHREAD_STACK_SIZE=2MB \
  -sPTHREAD_POOL_SIZE='Math.min(navigator.hardwareConcurrency||4,32)' \
  -sPROXY_TO_PTHREAD \
  -sEXIT_RUNTIME=1 \
  -sMODULARIZE=1 \
  -sEXPORT_ES6=1 \
  -sEXPORT_NAME=createSolstice \
  -sENVIRONMENT=web,worker,node \
  -sFORCE_FILESYSTEM=1 \
  -sEXPORTED_RUNTIME_METHODS=FS,NODEFS \
  -lnodefs.js \
  -Wno-pthreads-mem-growth \
  -o "${OUT}/solstice.mjs"

echo "${EMCC_VERSION}" > "${OUT}/EMSDK_VERSION"
# The revisions this module was built from (AUD-05): one line per source,
# "<dir> <url> <commit> [<tag>]", then emsdk: its pinned commit and version,
# or "external" and the version of the emcc that was used.
{
  printf '%s' "${SOURCES}"
  if [ -n "${EMSDK_EXTERNAL}" ]; then
    echo "emsdk external ${EMCC_VERSION}"
  else
    echo "emsdk https://github.com/emscripten-core/emsdk.git ${EMSDK_COMMIT} ${EMSDK_VERSION}"
  fi
} > "${OUT}/SOURCES"
step "done"
ls -l "${OUT}"
