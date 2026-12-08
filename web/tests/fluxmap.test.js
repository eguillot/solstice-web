// Unit tests of the flux map export (CSV rows, projection plane, raster).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSimulation } from '../src/parsers.js';
import {
  fieldSide,
  mapCells,
  mapPlane,
  mapRange,
  mapStats,
  mapsToCsv,
  rasterizeMap,
} from '../src/fluxmap.js';

const FIELD = 'Front_faces_Absorbed_flux';
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const closeVec = (a, b) => a.forEach((v, k) => close(v, b[k]));

/** A 2 m × 1 m rectangle split into two triangles, with given corners. */
function rectangle(corners, values = [10, 1, 30, 2]) {
  return {
    title: 'tower.receptor',
    points: new Float32Array(corners.flat()),
    polygons: [
      [0, 1, 2],
      [0, 2, 3],
    ],
    lines: [],
    cellData: [{ name: FIELD, components: 2, table: 'default', values: new Float64Array(values) }],
    lookupTables: {},
  };
}

// Horizontal, counter-clockwise seen from above: the front side faces +Z.
const flat = rectangle([
  [0, 0, 5],
  [2, 0, 5],
  [2, 1, 5],
  [0, 1, 5],
]);

test('flux map: cells have centroid, area, estimate and error', () => {
  const cells = mapCells(flat, FIELD);
  assert.equal(cells.length, 2);
  closeVec(cells[0].centroid, [4 / 3, 1 / 3, 5]);
  close(cells[0].area, 1);
  close(cells[1].area, 1);
  assert.deepEqual(
    cells.map((c) => [c.estimate, c.error]),
    [
      [10, 1],
      [30, 2],
    ],
  );
  assert.deepEqual(mapRange(flat, FIELD), [10, 30]);
  assert.throws(() => mapCells(flat, 'Back_faces_Absorbed_flux'), /no cell array/);
});

test('flux map: CSV, one row per triangle', () => {
  const lines = mapsToCsv([flat], FIELD).trimEnd().split('\n');
  assert.equal(lines[0], 'receiver,triangle,x,y,z,area_m2,estimate_W_m2,std_error_W_m2');
  assert.equal(lines.length, 3);
  const row = lines[2].split(',');
  assert.deepEqual([row[0], row[1], row.slice(5).map(Number)], ['tower.receptor', '1', [1, 30, 2]]);
  // Maps without the field are skipped.
  assert.equal(mapsToCsv([flat], 'other').trimEnd().split('\n').length, 1);
});

test('flux map: projection plane, front side towards the viewer', () => {
  const p = mapPlane(flat);
  closeVec(p.normal, [0, 0, 1]);
  closeVec(p.u, [1, 0, 0]);
  closeVec(p.v, [0, 1, 0]);
  // Vertical receiver facing -X (seen from -X, "up" is +Z and "right" is -Y).
  const wall = mapPlane(
    rectangle([
      [0, 0, 0],
      [0, -2, 0],
      [0, -2, 1],
      [0, 0, 1],
    ]),
  );
  closeVec(wall.normal, [-1, 0, 0]);
  closeVec(wall.u, [0, -1, 0]);
  closeVec(wall.v, [0, 0, 1]);
});

test('flux map: raster covers the receiver with the colormap', () => {
  const image = rasterizeMap(flat, FIELD, { size: 100 });
  assert.deepEqual([image.width, image.height], [100, 50]);
  assert.deepEqual(image.extent, [2, 1]);
  assert.deepEqual(image.range, [10, 30]);
  const pixel = (i, j) => [
    ...image.rgba.slice(4 * (j * image.width + i), 4 * (j * image.width + i) + 4),
  ];
  // Every pixel is inside the rectangle: no gap along the shared diagonal.
  for (let k = 3; k < image.rgba.length; k += 4) assert.equal(image.rgba[k], 255);
  // Image y goes down: the bottom right corner is triangle 0 (min, dark), the
  // top left corner triangle 1 (max, bright).
  const dark = pixel(99, 49);
  const bright = pixel(0, 0);
  assert.ok(dark[0] + dark[1] + dark[2] < 30, `${dark}`);
  assert.ok(bright[0] + bright[1] + bright[2] > 600, `${bright}`);
});

test('flux map: real receiver map (heliostat-field fixture)', () => {
  const fixture = readFileSync(new URL('fixtures/simulation.txt', import.meta.url), 'utf8');
  const [result] = parseSimulation(fixture);
  const [map] = result.maps;
  const field = 'Front_faces_Incoming_flux';
  const cells = mapCells(map, field);
  // The triangles tile the receiver: their areas sum to its area.
  close(
    cells.reduce((s, c) => s + c.area, 0),
    result.receivers[0].area,
    1e-3,
  );
  const rows = mapsToCsv(result.maps, field).trimEnd().split('\n');
  assert.equal(rows.length, map.polygons.length + 1);
  const image = rasterizeMap(map, field, { size: 64 });
  assert.equal(Math.max(image.width, image.height), 64);
});

test('flux map: back side arrays are seen from the back', () => {
  assert.equal(fieldSide('Back_faces_Incoming_flux'), 'back');
  assert.equal(fieldSide('Front_faces_Absorbed_flux'), 'front');
  const back = mapPlane(flat, 'back');
  closeVec(back.normal, [0, 0, -1]);
  closeVec(back.v, [0, 1, 0]);
  closeVec(back.u, [-1, 0, 0]); // mirrored: seen from below
  // The raster of a back array is the mirror image of the front one.
  const map = structuredClone(flat);
  map.cellData.push({ ...map.cellData[0], name: 'Back_faces_Absorbed_flux' });
  const front = rasterizeMap(map, FIELD, { size: 20 });
  const rear = rasterizeMap(map, 'Back_faces_Absorbed_flux', { size: 20 });
  const at = (img, i, j) => img.rgba[4 * (j * img.width + i)];
  assert.equal(at(rear, 19, 0), at(front, 0, 0));
  assert.notEqual(at(rear, 0, 0), at(front, 0, 0));
});

test('flux map: planarity flags curved receivers, common range', () => {
  assert.equal(mapPlane(flat).planarity, 1);
  // Two faces of a box, at a right angle: |a + b| / (|a| + |b|) = 1 / sqrt(2).
  const folded = {
    ...flat,
    points: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 0, -1]),
    polygons: [
      [0, 1, 2],
      [0, 3, 1],
    ],
  };
  close(mapPlane(folded).planarity, Math.SQRT1_2, 1e-6);
  const image = rasterizeMap(flat, FIELD, { size: 10, range: [0, 100] });
  assert.deepEqual(image.range, [0, 100]);
});

test('flux map totals: power of a map is its receiver total', () => {
  const fixture = readFileSync(new URL('fixtures/simulation.txt', import.meta.url), 'utf8');
  const [result] = parseSimulation(fixture);
  const stats = mapStats(result.maps[0], 'Back_faces_Incoming_flux');
  const rcv = result.receivers[0];
  assert.equal(stats.triangles, result.maps[0].polygons.length);
  close(stats.area, rcv.area, 1e-3);
  // Solstice prints the receiver total with 6 significant digits.
  close(stats.power, rcv.back.incomingFlux.E, 0.5);
  assert.equal(stats.powerError, null); // no realisation count given
  // Standard error of the power from the triangles' (correlated) estimates:
  // Solstice's own receiver total, not the quadratic sum (636.6 W).
  const withError = mapStats(result.maps[0], 'Back_faces_Incoming_flux', {
    realisations: result.counts.realisations,
  });
  close(withError.powerError, rcv.back.incomingFlux.SE, 0.01);
  assert.equal(withError.powerErrorExact, true); // planar receiver
  close(stats.mean, stats.power / stats.area);
  assert.ok(stats.min <= stats.mean && stats.mean <= stats.max);

  const s = mapStats(flat, FIELD); // 1 m² at 10 W/m², 1 m² at 30 W/m²
  close(s.area, 2);
  close(s.power, 40);
  close(s.mean, 20);
  assert.deepEqual([s.min, s.max], [10, 30]);
});
