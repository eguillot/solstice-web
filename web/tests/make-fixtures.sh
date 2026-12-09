#!/bin/sh
# Regenerate the parser test fixtures (tests/fixtures/) with the WebAssembly
# build of Solstice, on the heliostat-field example. One thread (-t 1), so
# that the outputs are reproducible (Solstice's random streams depend on the
# thread count). Requires ./wasm/build.sh to have run.
#
#   web/tests/make-fixtures.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
solstice="node $here/../../wasm/solstice-node.mjs -t 1"
out="$here/fixtures"
cd "$here/../src/examples"

scene=heliostat-field.yaml
receivers=heliostat-field_receiver.yaml

# Simulation for two sun directions (-D), with a receiver flux map.
$solstice -n 500 -D 180,45 -D 90,60 -R "$receivers" "$scene" > "$out/simulation.txt"
# Simulation with sun positions computed by Solstice from a location and
# times (-L, -T, -A): another block header. 02:00 UTC is below the horizon.
$solstice -n 500 -L 43.605,1.445 -A psa -T 2026-06-21T08:00:00 -T 2026-06-21T12:00:00 \
  -T 2026-06-21T02:00:00 -R "$receivers" "$scene" > "$out/simulation-time.txt"
# Geometry dump, radiative paths, rendering.
$solstice -D 180,45 -g format=obj:split=object "$scene" > "$out/geometry.obj"
$solstice -n 5 -D 180,45 -p default "$scene" > "$out/paths.vtk"
$solstice -D 180,45 -D 90,60 -r img=8x6:spp=1 "$scene" > "$out/render.ppm"
# Which side of a dumped map is the front: a plane and a cylinder lit from
# below (tests/fixtures/front-sides/scene.yaml).
(cd "$out/front-sides" && $solstice -n 2000 -D 0,60 -R receivers.yaml scene.yaml) \
  > "$out/front-sides.txt"
# Error messages ("file:line:column: message", "<tab>by file:line:column"),
# on broken copies of the tower plant example; stderr only.
tmp=$(mktemp -d)
cp tower-plant.yaml tower-plant_receiver.yaml "$tmp"
: > "$out/solstice-errors.txt"
for edit in 's/dni: 900/dni 900/' 's/dni: 900/dnii: 900/' 's/dni: 900/dni: abc/' 's/^    dni/\tdni/'; do
  sed "$edit" tower-plant.yaml > "$tmp/tower-plant.yaml"
  (cd "$tmp" && $solstice -n 10 -D 270,55 -R tower-plant_receiver.yaml tower-plant.yaml \
    > /dev/null 2>> "$out/solstice-errors.txt") || true
done
cp tower-plant.yaml "$tmp"
sed 's/per_primitive/per_primitiv/' tower-plant_receiver.yaml > "$tmp/r.yaml"
(cd "$tmp" && $solstice -n 10 -D 270,55 -R r.yaml tower-plant.yaml \
  > /dev/null 2>> "$out/solstice-errors.txt") || true
(cd "$tmp" && $solstice -n 10 -D 270,55 -R missing.yaml tower-plant.yaml \
  > /dev/null 2>> "$out/solstice-errors.txt") || true
rm -r "$tmp"
