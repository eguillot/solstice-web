import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MergedMesh, mergeGroups } from '../src/mergedmesh.js';

// Two unit squares at x = 0 and x = 10, sharing one array of vertices, of
// which the first is not used.
const square = (x) => [x, 0, 0, x + 1, 0, 0, x + 1, 1, 0, x, 1, 0];
const vertices = new Float32Array([9, 9, 9, ...square(0), ...square(10)]);
const faces = (v) => [v, v + 1, v + 2, v, v + 2, v + 3];
const groups = [
  { name: 'a', material: 'matte', faces: faces(1) },
  { name: 'b', material: 'matte', faces: faces(5) },
];
const mesh = () => new MergedMesh(vertices, groups, new THREE.MeshBasicMaterial());
const hits = (object, x) => {
  const down = new THREE.Vector3(0, 0, -1);
  return new THREE.Raycaster(new THREE.Vector3(x, 0.4, 5), down).intersectObject(object);
};

test('groups are put one after the other, with the vertices they use', () => {
  const { positions, index, ranges } = mergeGroups(vertices, groups);
  assert.deepEqual([...positions], [...square(0), ...square(10)]);
  assert.deepEqual([...index], [...faces(0), ...faces(4)]);
  assert.deepEqual(ranges, [
    { start: 0, count: 6 },
    { start: 6, count: 6 },
  ]);
});

test('a vertex shared by two groups is copied: each keeps its own normals', () => {
  const corner = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const merged = new MergedMesh(
    corner,
    [
      { name: 'floor', material: 'matte', faces: [0, 1, 2] },
      { name: 'wall', material: 'matte', faces: [0, 1, 3] },
    ],
    new THREE.MeshBasicMaterial(),
  );
  const { normal } = merged.geometry.attributes;
  assert.equal(normal.count, 6);
  assert.deepEqual(new THREE.Vector3().fromBufferAttribute(normal, 0).toArray(), [0, 0, 1]);
  assert.deepEqual(new THREE.Vector3().fromBufferAttribute(normal, 3).toArray(), [0, -1, 0]);
});

test('an object is hidden, then shown again, without the others', () => {
  const merged = mesh();
  const before = [...merged.geometry.index.array];
  merged.show((name) => name !== 'a');
  assert.deepEqual([...merged.geometry.index.array], [0, 0, 0, 0, 0, 0, ...faces(4)]);
  assert.equal(hits(merged, 0.6).length, 0);
  assert.equal(hits(merged, 10.6).length, 1);
  merged.show(() => true);
  assert.deepEqual([...merged.geometry.index.array], before);
  assert.equal(hits(merged, 0.6).length, 1);
});

test('a ray meets the objects on its way, and leaves the whole to draw', () => {
  const merged = mesh();
  const [hit, ...others] = hits(merged, 10.6);
  assert.equal(others.length, 0);
  assert.equal(hit.distance, 5);
  assert.equal(hits(merged, 5).length, 0);
  assert.deepEqual(merged.geometry.drawRange, { start: 0, count: Infinity });
});

test('a ray that passes by a long, thin object does not try its triangles', () => {
  const bar = new Float32Array([-50, 0, 0, 50, 0, 0, 50, 1, 0]);
  const groups = [{ name: 'bar', material: 'matte', faces: [0, 1, 2] }];
  const merged = new MergedMesh(bar, groups, new THREE.MeshBasicMaterial());
  const tried = [];
  const { geometry } = merged;
  const setDrawRange = geometry.setDrawRange.bind(geometry);
  geometry.setDrawRange = (start, count) => {
    if (count !== Infinity) tried.push(start);
    setDrawRange(start, count);
  };
  const down = new THREE.Vector3(0, 0, -1);
  const cast = (y) =>
    new THREE.Raycaster(new THREE.Vector3(40, y, 5), down).intersectObject(merged).length;
  assert.equal(cast(20), 0); // in the sphere around the bar, not in its box
  assert.deepEqual(tried, []);
  assert.equal(cast(0.5), 1);
  assert.deepEqual(tried, [0]);
});
