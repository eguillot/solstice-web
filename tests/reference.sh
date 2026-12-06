#!/bin/sh
# Check the WebAssembly build against the reference results shipped with
# Solstice (yaml/*.ref), using the upstream test driver
# (src/test_solstice_simulation.c) compiled natively. Each reference case is
# re-run through Node.js (wasm/solstice-node.mjs) and every Monte-Carlo
# estimate must agree with the reference within its uncertainty.
#
# Usage: tests/reference.sh   (after wasm/build.sh)
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
WORK=${WORK:-"${ROOT}/wasm/.work"}
SOLSTICE_SRC="${WORK}/src/solstice"
TMP=$(mktemp -d)
trap 'rm -rf "${TMP}"' EXIT

cc -O1 -I"${WORK}/prefix/include" \
  "${SOLSTICE_SRC}/src/test_solstice_simulation.c" -o "${TMP}/test_solstice_simulation" -lm

cat > "${TMP}/solstice" <<WRAPPER
#!/bin/sh
exec node "${ROOT}/wasm/solstice-node.mjs" "\$@"
WRAPPER
chmod +x "${TMP}/solstice"

cd "${SOLSTICE_SRC}/yaml"
status=0
for ref in *.ref; do
  case=${ref%.ref}
  if "${TMP}/test_solstice_simulation" "${TMP}/solstice" ./ "${case}" > "${TMP}/${case}.log" 2>&1; then
    echo "PASS ${case}"
  else
    echo "FAIL ${case}"
    tail -n 5 "${TMP}/${case}.log"
    status=1
  fi
done
exit "${status}"
