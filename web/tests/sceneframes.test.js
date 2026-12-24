// Frames of the scene's objects: YAML reading, Solstice's rotations, and the
// frames checked against geometry dumped by Solstice itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSimulation } from '../src/parsers.js';
import { mapCylinder, mapPlane } from '../src/fluxmap.js';
import { parseYaml, receiverFrames, sceneFrames, solsticeRotation } from '../src/sceneframes.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const closeVec = (a, b, eps) => a.forEach((v, k) => close(v, b[k], eps));
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const column = (R, k) => R.map((row) => row[k]);

test('scene frames: YAML values, anchors, aliases, merges', () => {
  const doc = parseYaml(`# comment
- material: &black {matte: {reflectivity: 0}}  # flow
- entity:
    name: "a b"
    flag: true
    none: ~
    list: [1, -2.5e1, 'it''s', x]
    geometry:
    - material: *black
      plane: {slices: 2}
    base: &base {k: 1, j: 2}
    merged: {<<: *base, j: 3}
    text: |
      two
      lines
`);
  assert.deepEqual(doc[0].material, { matte: { reflectivity: 0 } });
  const e = doc[1].entity;
  assert.equal(e.name, 'a b');
  assert.equal(e.flag, true);
  assert.equal(e.none, null);
  assert.deepEqual(e.list, [1, -25, "it's", 'x']);
  assert.equal(e.geometry[0].material, doc[0].material);
  assert.deepEqual(e.merged, { k: 1, j: 3 });
  assert.match(e.text, /two\s+lines/);
  assert.throws(() => parseYaml('- a: *nowhere'), /Unknown alias/);
});

test('scene frames: every type of scalar, in a mapping, a sequence and as a key', () => {
  const scalars = [
    ['1', 1],
    ['-1.5e3', -1500],
    ['.5', 0.5],
    ['true', true],
    ['False', false],
    ['null', null],
    ['~', null],
    ['plain text', 'plain text'],
    ['12 m', '12 m'],
    ['"1"', '1'],
  ];
  for (const [text, value] of scalars) {
    assert.deepEqual(parseYaml(`a: ${text}\nb: 2\n`), { a: value, b: 2 }, `value ${text}`);
    assert.deepEqual(parseYaml(`a: [${text}, 2]\n`), { a: [value, 2] }, `flow ${text}`);
    assert.deepEqual(parseYaml(`- ${text}\n- 2\n`), [value, 2], `item ${text}`);
    assert.deepEqual(parseYaml(`a: &x ${text}\nb: *x\n`), { a: value, b: value }, `anchor ${text}`);
  }
  for (const key of ['1', 'true', 'null']) assert.deepEqual(parseYaml(`${key}: 2\n`), { [key]: 2 });
  assert.deepEqual(parseYaml('a:\nb: 2\n'), { a: null, b: 2 }, 'empty value');
});

test("scene frames: Solstice's rotation Rx·Ry·Rz, in degrees", () => {
  for (const r of [
    [10, 20, 30],
    [-90, 45, 180],
  ]) {
    const R = solsticeRotation(r);
    // Orthonormal, direct.
    for (let i = 0; i < 3; i += 1)
      for (let j = 0; j < 3; j += 1) {
        const dot = R.reduce((acc, row) => acc + row[i] * row[j], 0);
        close(dot, i === j ? 1 : 0, 1e-12);
      }
  }
  closeVec(column(solsticeRotation([0, 90, 0]), 2), [1, 0, 0], 1e-12); // z to +X
  closeVec(column(solsticeRotation([90, 0, 0]), 2), [0, -1, 0], 1e-12); // z to -Y
  closeVec(column(solsticeRotation([0, 0, 90]), 0), [0, 1, 0], 1e-12); // x to +Y
  // Z first, then Y, then X: x -> Rz(90) -> +Y -> Ry(90) -> +Y -> Rx(90) -> +Z.
  closeVec(column(solsticeRotation([90, 90, 90]), 0), [0, 0, 1], 1e-12);
});

// Groups of an OBJ dump (-g format=obj:split=object): name -> triangles.
function objGroups(text) {
  const groups = new Map();
  for (const block of text.split('---')) {
    const name = block.match(/^g (.+)$/m)?.[1];
    if (!name) continue;
    const v = [...block.matchAll(/^v (\S+) (\S+) (\S+)$/gm)].map((m) => m.slice(1, 4).map(Number));
    const f = [...block.matchAll(/^f (\d+) (\d+) (\d+)$/gm)].map((m) =>
      m.slice(1, 4).map((i) => v[Number(i) - 1]),
    );
    groups.set(name, f);
  }
  return groups;
}
const sub = (a, b) => a.map((x, k) => x - b[k]);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a) => a.map((x) => x / Math.hypot(...a));

test('scene frames: against the geometry Solstice dumped (heliostat-field)', () => {
  const frames = sceneFrames(parseYaml(read('../src/examples/heliostat-field.yaml')));
  const groups = objGroups(read('fixtures/geometry.obj'));
  // tower.receiver: a plane turned by [90, 0, 0] under the tower; its local z
  // is the counter-clockwise normal of its dumped triangles (a punched
  // surface, OPEN_QUESTIONS Q11).
  const receiver = frames.get('tower.receiver');
  assert.equal(receiver.pivot, null);
  closeVec(receiver.frame.t, [0, 0, 42], 1e-12);
  const [a, b, c] = groups.get('tower.receiver')[0];
  closeVec(column(receiver.objects[0].frame.R, 2), unit(cross(sub(b, a), sub(c, a))), 1e-6);
  // tower: a cylinder moved up 20 m by its shape's transform; its axis, the
  // local z, along +Z: the dumped vertices span z = 20 ± h/2 around it.
  const tower = frames.get('tower');
  assert.equal(tower.objects[0].shape, 'cylinder');
  closeVec(tower.objects[0].frame.t, [0, 0, 20], 1e-12);
  closeVec(column(tower.objects[0].frame.R, 2), [0, 0, 1], 1e-12);
  // Heliostats: moved by their pivots, not computed.
  assert.equal(frames.get('H1').pivot, null);
  assert.equal(frames.get('H1.pivot').pivot, 'H1.pivot');
  assert.equal(frames.get('H1.pivot.reflector').frame, null);
  assert.equal(frames.get('H1.pivot.reflector').pivot, 'H1.pivot');
});

test('scene frames: against receiver maps (front-sides fixture)', () => {
  const frames = sceneFrames(parseYaml(read('fixtures/front-sides/scene.yaml')));
  const [result] = parseSimulation(read('fixtures/front-sides.txt'));
  const map = (n) => result.maps.find((m) => m.title === n);
  // A plane: local z is its front normal; a cylinder turned by [0, 90, 0]:
  // local z is its axis, along +X.
  closeVec(column(frames.get('flat').objects[0].frame.R, 2), mapPlane(map('flat')).normal, 1e-6);
  const axis = mapCylinder(map('tube')).axis;
  const z = column(frames.get('tube').objects[0].frame.R, 2);
  close(Math.abs(z.reduce((acc, v, k) => acc + v * axis[k], 0)), 1, 1e-6);
  closeVec(z, [1, 0, 0], 1e-12);
});

test('scene frames: what the reader offers for a receiver', () => {
  const frames = sceneFrames(parseYaml(read('../src/examples/microsolr.yaml')));
  const offered = receiverFrames(frames, 'parab_trough_e.pt_pivot.tube_steel');
  assert.deepEqual(
    offered.map((f) => f.label),
    ['tube_steel: its cylinder', 'tube_steel', 'pt_pivot', 'parab_trough_e'],
  );
  // Below the pivot, nothing is computed; above it, the frame is known.
  assert.ok(offered.slice(0, 3).every((f) => f.axes === null && /pivot/.test(f.note)));
  // parab_trough_e is turned by [0, 0, -90]: its x along -Y, y along +X;
  // the tube's axis (its shape's z after [0, 90, 0]) is along Y, as the map
  // shows.
  const [x, y, z] = offered[3].axes;
  closeVec(x, [0, -1, 0], 1e-12);
  closeVec(y, [1, 0, 0], 1e-12);
  closeVec(z, [0, 0, 1], 1e-12);
  assert.deepEqual(receiverFrames(frames, 'nowhere'), []);
});
