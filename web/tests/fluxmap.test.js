// Unit tests of the flux map export (CSV rows, projection plane, raster).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSimulation } from '../src/parsers.js';
import {
  fieldSide,
  mapCells,
  mapCylinder,
  mapLayout,
  mapFrameAt,
  mapPointAt,
  mirrorOrientH,
  mirrorOrientV,
  roiPolygon,
  roiStats,
  rotateOrient,
  ORIENT_IDENTITY,
  mapPlane,
  mapRange,
  mapStats,
  mapsToCsv,
  mapRulers,
  niceTicks,
  orientNames,
  rasterizeMap,
} from '../src/fluxmap.js';

const FIELD = 'Front_faces_Absorbed_flux';
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const closeVec = (a, b, eps) => a.forEach((v, k) => close(v, b[k], eps));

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

/**
 * A cylinder (or an arc of one) as a map: `slices` around, `stacks` along
 * the axis, from angle a0 to a1; normals outward (counter-clockwise seen
 * from outside) unless `inward`. `frame(x, y, z)` places it.
 */
function cylinderMap({
  radius = 2,
  height = 4,
  slices = 32,
  stacks = 4,
  a0 = 0,
  a1 = 2 * Math.PI,
  inward = false,
  frame = (x, y, z) => [x + 1, y + 2, z + 10],
} = {}) {
  const closed = Math.abs(a1 - a0 - 2 * Math.PI) < 1e-9;
  const columns = closed ? slices : slices + 1;
  const points = [];
  for (let j = 0; j <= stacks; j += 1) {
    for (let i = 0; i < columns; i += 1) {
      const a = a0 + ((a1 - a0) * i) / slices;
      points.push(frame(radius * Math.cos(a), radius * Math.sin(a), (height * j) / stacks));
    }
  }
  const polygons = [];
  const id = (i, j) => j * columns + (i % columns);
  for (let j = 0; j < stacks; j += 1) {
    for (let i = 0; i < slices; i += 1) {
      const quad = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
      const tris = [
        [quad[0], quad[1], quad[2]],
        [quad[0], quad[2], quad[3]],
      ];
      for (const t of tris) polygons.push(inward ? [t[0], t[2], t[1]] : t);
    }
  }
  const values = new Float64Array(polygons.length * 2);
  polygons.forEach((_, c) => {
    values[2 * c] = c;
    values[2 * c + 1] = 1;
  });
  return {
    title: 'tube',
    points: new Float32Array(points.flat()),
    polygons,
    lines: [],
    cellData: [{ name: FIELD, components: 2, table: 'default', values }],
    lookupTables: {},
  };
}

test('flux map layout: cylinders found and unwrapped', () => {
  const tube = cylinderMap();
  const cyl = mapCylinder(tube);
  closeVec(cyl.axis, [0, 0, 1], 1e-6);
  closeVec(cyl.center.slice(0, 2), [1, 2], 1e-5);
  close(cyl.radius, 2, 1e-5);
  const layout = mapLayout(tube);
  assert.equal(layout.kind, 'cylinder');
  assert.equal(layout.cylinder.outward, true);
  const us = layout.corners.filter((_, i) => i % 2 === 0);
  const vs = layout.corners.filter((_, i) => i % 2 === 1);
  // Unwrapped: the arc length 2πR around the axis, the height along it.
  close(Math.max(...us) - Math.min(...us), 2 * Math.PI * 2, 1e-4);
  close(Math.max(...vs) - Math.min(...vs), 4, 1e-5);
  // Every triangle keeps its area (no triangle stretched across the cut).
  for (let t = 0; t < tube.polygons.length; t += 1) {
    const k = layout.corners.subarray(t * 6, t * 6 + 6);
    const area = Math.abs((k[2] - k[0]) * (k[5] - k[1]) - (k[3] - k[1]) * (k[4] - k[0])) / 2;
    assert.ok(area < 0.2, `triangle ${t}: area ${area}`);
  }

  // A closed cylinder is cut opposite its flux: lit around angle 0 (+X),
  // the lit triangles end up in the middle of the band, not at its edges.
  const lit = Float64Array.from(tube.polygons, (ids) => {
    const x = ids.slice(0, 3).reduce((acc, id) => acc + tube.points[3 * id] - 1, 0) / 3;
    return x > 1.5 ? 1 : 0;
  });
  const cutLayout = mapLayout(tube, 'front', { weights: lit });
  const cu = cutLayout.corners.filter((_, i) => i % 2 === 0);
  const [lo, hi] = [Math.min(...cu), Math.max(...cu)];
  tube.polygons.forEach((_, t) => {
    if (!lit[t]) return;
    for (let k = 0; k < 3; k += 1) {
      const u = (cutLayout.corners[t * 6 + 2 * k] - lo) / (hi - lo);
      assert.ok(u > 0.3 && u < 0.7, `lit triangle ${t} at ${u}`);
    }
  });

  // Lit around angle 0: the cut is opposite, at π, on the 45° grid.
  close(cutLayout.cylinder.cut, Math.PI, 1e-9);
  assert.equal(cutLayout.cylinder.closed, true);
  // Lit around 30°: opposite is −150°, snapped to −135°.
  const lit30 = Float64Array.from(tube.polygons, (ids) => {
    const c = [0, 1].map(
      (d) => ids.slice(0, 3).reduce((a, id) => a + tube.points[3 * id + d], 0) / 3,
    );
    const a = Math.atan2(c[1] - 2, c[0] - 1);
    return Math.abs(a - Math.PI / 6) < 0.6 ? 1 : 0;
  });
  close(mapLayout(tube, 'front', { weights: lit30 }).cylinder.cut, (-3 * Math.PI) / 4, 1e-9);
  // No flux, or flux all around (no clear side): cut at −e1 whatever the
  // noise, so that maps of the same tube compare.
  close(layout.cylinder.cut, Math.PI, 1e-9);
  const around = Float64Array.from(tube.polygons, (_, t) => 1 + 0.1 * Math.sin(7 * t));
  close(mapLayout(tube, 'front', { weights: around }).cylinder.cut, Math.PI, 1e-9);

  // The back side is seen from inside (mirrored); the winding does not matter.
  const back = mapLayout(tube, 'back');
  assert.equal(back.cylinder.outward, false);
  assert.equal(mapLayout(cylinderMap({ inward: true })).cylinder.outward, true);
  close(back.corners[0], -layout.corners[0], 1e-9);

  // Half a cylinder, axis along X: an arc of length π R, not cut in the middle.
  const arc = cylinderMap({
    a0: 0,
    a1: Math.PI,
    slices: 16,
    frame: (x, y, z) => [z, x, y],
  });
  const arcLayout = mapLayout(arc);
  assert.equal(arcLayout.kind, 'cylinder');
  closeVec(arcLayout.cylinder.axis, [1, 0, 0], 1e-6);
  const au = arcLayout.corners.filter((_, i) => i % 2 === 0);
  close(Math.max(...au) - Math.min(...au), 2 * Math.PI, 0.02);

  // Not a cylinder: a planar map, and a folded one, keep their plane.
  assert.equal(mapCylinder(flat), null);
  assert.equal(mapLayout(flat).kind, 'plane');
});

test('flux map reader: what is under a pixel', () => {
  // 2 m × 1 m at z = 5: 10 W/m² on [0,0]-[2,0]-[2,1], 30 W/m² on [0,0]-[2,1]-[0,1].
  const image = rasterizeMap(flat, FIELD, { size: 200 });
  assert.equal(image.layout.kind, 'plane');
  assert.deepEqual(image.pixel, [0.01, 0.01]);
  assert.equal(image.stretch, 1);
  // Near the corner (2, 0): first triangle; near (0, 1): the second.
  const a = mapPointAt(flat, FIELD, image, 190, 90);
  assert.equal(a.cell, 0);
  assert.equal(a.estimate, 10);
  assert.equal(a.error, 1);
  closeVec(a.position, [1.9, 0.1, 5], 1e-6);
  const b = mapPointAt(flat, FIELD, image, 10, 10);
  assert.equal(b.cell, 1);
  closeVec(b.position, [0.1, 0.9, 5], 1e-6);
  assert.equal(mapPointAt(flat, FIELD, image, -1, 10), null);
  assert.equal(mapPointAt(flat, FIELD, image, 250, 10), null);

  // On an unwrapped cylinder, the 3D point is on the surface.
  const tube = cylinderMap();
  const t = rasterizeMap(tube, FIELD, { size: 400 });
  const p = mapPointAt(tube, FIELD, t, t.width / 3, t.height / 2);
  assert.ok(p);
  close(Math.hypot(p.position[0] - 1, p.position[1] - 2), 2, 0.01);
  close(p.position[2], 10 + 4 * (1 - t.height / 2 / t.height), 0.02);

  // A long map stretched across: at most 4 times longer than wide, and the
  // pointer still finds the right 3D point.
  const long = cylinderMap({ radius: 0.07, height: 12, slices: 16 });
  const s = rasterizeMap(long, FIELD, { size: 400, maxAspect: 4 });
  assert.equal(s.height, 400);
  assert.equal(s.width, 100);
  close(s.stretch, 12 / (2 * Math.PI * 0.07) / 4, 1e-3);
  const q = mapPointAt(long, FIELD, s, 50, 100);
  close(Math.hypot(q.position[0] - 1, q.position[1] - 2), 0.07, 1e-3);
  close(q.position[2], 10 + 12 * 0.75, 0.05);
});

test('flux map reader: turned, mirrored, zoomed views', () => {
  // A quarter turn clockwise: the 2 m × 1 m map stands 1 m wide, 2 m high;
  // the point (1.9, 0.1) is now at the bottom left.
  const cw = rotateOrient(ORIENT_IDENTITY);
  const r = rasterizeMap(flat, FIELD, { size: 200, orient: cw });
  assert.deepEqual([r.width, r.height], [100, 200]);
  closeVec(mapPointAt(flat, FIELD, r, 10, 190).position, [1.9, 0.1, 5], 1e-6);
  // Seen from the same side: +Y to the right, -X up, +Z towards the viewer.
  const f = mapFrameAt(r, 50, 100);
  closeVec(f.right, [0, 1, 0], 1e-12);
  closeVec(f.up, [-1, 0, 0], 1e-12);
  closeVec(f.out, [0, 0, 1], 1e-12);
  // Four quarter turns, or two mirrors and a half turn, give the identity.
  assert.deepEqual(rotateOrient(rotateOrient(rotateOrient(cw))), [1, 0, 0, 1]);
  assert.deepEqual(
    mirrorOrientV(mirrorOrientH(rotateOrient(cw))).map((x) => x + 0),
    [1, 0, 0, 1],
  );
  // A left-right mirror: the point moves to the left, +Z goes away.
  const m = rasterizeMap(flat, FIELD, { size: 200, orient: mirrorOrientH(ORIENT_IDENTITY) });
  closeVec(mapPointAt(flat, FIELD, m, 10, 90).position, [1.9, 0.1, 5], 1e-6);
  closeVec(mapFrameAt(m, 10, 90).out, [0, 0, -1], 1e-12);

  // Zoomed twice in a 100 × 100 viewport about (1.9, 0.1): that point at
  // the centre, 1 cm per pixel.
  const z = rasterizeMap(flat, FIELD, {
    size: 200,
    viewport: [100, 100],
    zoom: 2,
    center: [1.9, 0.1],
  });
  assert.deepEqual([z.width, z.height], [100, 100]);
  closeVec(z.pixel, [0.01, 0.01], 1e-12);
  closeVec(mapPointAt(flat, FIELD, z, 50, 50).position, [1.9, 0.1, 5], 1e-6);
  assert.deepEqual(z.bounds, [0, 0, 2, 1]);

  // Unwrapped cylinder: up is the axis, out the outward radius there.
  const tube = cylinderMap();
  for (const orient of [ORIENT_IDENTITY, cw, mirrorOrientV(ORIENT_IDENTITY)]) {
    const t = rasterizeMap(tube, FIELD, { size: 400, orient });
    for (const [x, y] of [
      [t.width * 0.3, t.height * 0.4],
      [t.width * 0.7, t.height * 0.6],
    ]) {
      const p = mapPointAt(tube, FIELD, t, x, y);
      const fr = mapFrameAt(t, x, y);
      const radial = [(p.position[0] - 1) / 2, (p.position[1] - 2) / 2, 0];
      const det = orient[0] * orient[3] - orient[1] * orient[2];
      closeVec(
        fr.out,
        radial.map((v) => v * det),
        0.03,
      );
      const axisShown = [orient[1], orient[3]]; // where the layout's up goes
      closeVec([fr.right[2], fr.up[2]], axisShown, 1e-9);
    }
  }
});

test('flux map region of interest: rectangles and ellipses, cut triangles', () => {
  // 2 m × 1 m: 10 W/m² on [0,0]-[2,0]-[2,1], 30 W/m² on [0,0]-[2,1]-[0,1].
  const layout = mapLayout(flat);
  const all = roiStats(
    flat,
    FIELD,
    layout,
    { kind: 'rectangle', u0: -1, v0: -1, u1: 3, v1: 2 },
    {
      realisations: 100,
    },
  );
  const map = mapStats(flat, FIELD, { realisations: 100 });
  assert.deepEqual([all.whole, all.cut], [2, 0]);
  close(all.area, map.area, 1e-12);
  close(all.power, map.power, 1e-12);
  close(all.powerError, map.powerError, 1e-12);
  assert.equal(all.powerErrorExact, true);
  // The left half, u in [0, 1]: 0.25 m² of the first triangle (below
  // v = u / 2), 0.75 m² of the second.
  const half = roiStats(
    flat,
    FIELD,
    layout,
    { kind: 'rectangle', u0: 0, v0: 0, u1: 1, v1: 1 },
    {
      realisations: 100,
    },
  );
  assert.deepEqual([half.whole, half.cut], [0, 2]);
  close(half.area, 1, 1e-12);
  close(half.power, 10 * 0.25 + 30 * 0.75, 1e-12);
  close(half.mean, 25, 1e-12);
  assert.deepEqual([half.min, half.max], [10, 30]);
  assert.equal(half.powerErrorExact, false);
  // Weighted outputs: s = Σ (f SE A)², P = Σ f E A.
  const [p0, p1] = [10 * 0.25, 30 * 0.75];
  const s2 = (1 * 0.25) ** 2 + (2 * 0.75) ** 2;
  close(half.powerError, Math.sqrt(s2 + (p0 * p0 + p1 * p1 - (p0 + p1) ** 2) / 100), 1e-12);
  // Same corners given the other way round.
  close(
    roiStats(flat, FIELD, layout, { kind: 'rectangle', u0: 1, v0: 1, u1: 0, v1: 0 }).power,
    25,
    1e-12,
  );
  // Outside the receiver: nothing.
  const none = roiStats(flat, FIELD, layout, { kind: 'rectangle', u0: 5, v0: 5, u1: 6, v1: 6 });
  assert.deepEqual(
    [none.whole, none.cut, none.area, none.power, none.powerError],
    [0, 0, 0, 0, null],
  );
  // An ellipse inscribed in [0.5, 1.5] × [0.25, 0.75]: area π·0.5·0.25.
  const e = roiStats(flat, FIELD, layout, {
    kind: 'ellipse',
    u0: 0.5,
    v0: 0.25,
    u1: 1.5,
    v1: 0.75,
  });
  close(e.area, Math.PI * 0.5 * 0.25, 1e-9);
  close(Math.abs(roiPolygon({ kind: 'ellipse', u0: 0, v0: 0, u1: 2, v1: 2 }).length), 128);
  // A mirrored view lays the triangles out clockwise: same totals.
  const mirrored = rasterizeMap(flat, FIELD, { orient: mirrorOrientH(ORIENT_IDENTITY) }).layout;
  close(
    roiStats(flat, FIELD, mirrored, { kind: 'rectangle', u0: -1, v0: 0, u1: 0, v1: 1 }).power,
    half.power,
    1e-12,
  );

  // An unwrapped cylinder keeps the areas: its whole band is its wall.
  const tube = cylinderMap();
  const t = mapLayout(tube);
  const band = roiStats(tube, FIELD, t, {
    kind: 'rectangle',
    u0: -100,
    v0: -100,
    u1: 100,
    v1: 100,
  });
  close(band.area, mapStats(tube, FIELD).area, 1e-9);
  assert.equal(band.powerErrorExact, false);
});

test('flux map sides: Solstice front side of a plane and of a cylinder', () => {
  // A mirror sends the sun up onto the underside of a plane and of a
  // horizontal cylinder (fixtures/front-sides/scene.yaml).
  const text = readFileSync(new URL('fixtures/front-sides.txt', import.meta.url), 'utf8');
  const [result] = parseSimulation(text);
  const [flat, tube] = ['flat', 'tube'].map((n) => result.receivers.find((r) => r.name === n));
  const mapOf = (n) => result.maps.find((m) => m.title === n);
  // Plane: lit from below, on its back side; its triangles' normal points up,
  // to its front side.
  assert.equal(flat.front.incomingFlux.E, 0);
  assert.ok(flat.back.incomingFlux.E > 0);
  closeVec(mapPlane(mapOf('flat')).normal, [0, 0, 1], 1e-9);
  // Cylinder: lit from outside, on its front side, although its triangles'
  // normals point inside.
  assert.ok(tube.front.incomingFlux.E > 0);
  assert.equal(tube.back.incomingFlux.E, 0);
  const map = mapOf('tube');
  const cyl = mapCylinder(map);
  let inward = 0;
  let wall = 0;
  for (const [t, ids] of map.polygons.entries()) {
    if (!cyl.wall[t]) continue; // caps
    wall += 1;
    const [a, b, d] = ids.slice(0, 3).map((i) => [0, 1, 2].map((k) => map.points[3 * i + k]));
    const n = [
      (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]),
      (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]),
      (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]),
    ];
    const r = [0, 1, 2].map((k) => (a[k] + b[k] + d[k]) / 3 - cyl.center[k]);
    if (n[0] * r[0] + n[1] * r[1] + n[2] * r[2] < 0) inward += 1;
  }
  assert.ok(wall > 0);
  assert.equal(inward, wall);
  assert.equal(mapLayout(map, 'front').cylinder.outward, true);
  // The flux is under the tube: in the unwrapped front view (seen from
  // outside), all of it on one side of the cut, as one band.
  const image = rasterizeMap(map, 'Front_faces_Incoming_flux', { size: 64 });
  assert.equal(image.layout.kind, 'cylinder');
});

test('flux map rulers: round ticks in metres of the view, at their pixels', () => {
  assert.deepEqual(niceTicks(-2.5, 2.5, 5), { step: 1, values: [-2, -1, 0, 1, 2] });
  assert.deepEqual(niceTicks(95.3, 97.1, 4).values, [95.5, 96, 96.5, 97]);
  assert.deepEqual(niceTicks(0, 0.3, 3).values, [0, 0.1, 0.2, 0.3]);
  assert.deepEqual(niceTicks(-0.25, 0.25, 2).values, [-0.2, 0, 0.2]);
  assert.deepEqual(niceTicks(1, 1).values, []);
  // A 2 m × 1 m map from u = 1 to 3, v = 5 to 6 (the view's metres).
  const image = { width: 200, height: 100, origin: [1, 6], pixel: [0.01, 0.01] };
  const { across, up } = mapRulers(image, { spacing: 50 });
  assert.deepEqual(
    across.ticks.map((t) => t.value),
    [1, 1.5, 2, 2.5, 3],
  );
  across.ticks.forEach((t) => close(t.x, (t.value - 1) / 0.01, 1e-6));
  assert.deepEqual(
    up.ticks.map((t) => t.value),
    [5, 5.5, 6],
  );
  close(up.ticks[0].y, 100, 1e-6); // the lowest tick at the bottom
  close(up.ticks[2].y, 0, 1e-6);
  // The directions of a turned or mirrored view, named.
  assert.deepEqual(orientNames(ORIENT_IDENTITY, ['arc length', 'axis']), {
    across: 'arc length',
    up: 'axis',
  });
  assert.deepEqual(orientNames(rotateOrient(ORIENT_IDENTITY), ['arc length', 'axis']), {
    across: 'axis',
    up: '−arc length',
  });
  assert.deepEqual(orientNames(mirrorOrientH(ORIENT_IDENTITY), ['a', 'b']), {
    across: '−a',
    up: 'b',
  });
});
