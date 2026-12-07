// Unit tests of the Solstice output parsers, on outputs produced by the
// WebAssembly build (tests/fixtures, regenerate with tests/make-fixtures.sh).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseGeometry,
  parseObj,
  parsePaths,
  parsePpm,
  parseRendering,
  parseSimulation,
  parseSolsticeErrors,
  sunAngles,
  sunLabel,
  sunSlug,
} from '../src/parsers.js';

const fixture = (name, encoding = 'utf8') =>
  readFileSync(new URL(`fixtures/${name}`, import.meta.url), encoding);

test('simulation: one block per sun direction', () => {
  const results = parseSimulation(fixture('simulation.txt'));
  assert.equal(results.length, 2);
  assert.deepEqual([results[0].sun.azimuth, results[0].sun.elevation], [180, 45]);
  assert.deepEqual([results[1].sun.azimuth, results[1].sun.elevation], [90, 60]);
  assert.equal(results[1].sun.vector.length, 3);
});

test('simulation: header, global and per entity results', () => {
  const [r] = parseSimulation(fixture('simulation.txt'));
  assert.deepEqual(r.counts, {
    global: 7,
    receivers: 1,
    primaries: 2,
    realisations: 500,
    failed: 0,
  });
  assert.equal(Object.keys(r.global).length, 7);
  assert.ok(r.global.potentialFlux.E > 0);
  assert.ok(r.global.cosFactor.E > 0 && r.global.cosFactor.E <= 1);

  // Energy conservation (solstice-output(5)).
  const g = r.global;
  const lhs = g.potentialFlux.E * g.cosFactor.E;
  const rhs =
    g.absorbedFlux.E + g.shadowLoss.E + g.missingLoss.E + g.materialsLoss.E + g.atmosphericLoss.E;
  assert.ok(Math.abs(lhs - rhs) / lhs < 0.05, `${lhs} vs ${rhs}`);

  assert.equal(r.receivers.length, 1);
  const rcv = r.receivers[0];
  assert.equal(rcv.name, 'tower.receiver');
  assert.equal(rcv.area, 24);
  assert.ok(rcv.front.valid || rcv.back.valid);
  assert.ok('efficiency' in rcv.front);

  assert.equal(r.primaries.length, 2);
  assert.deepEqual(r.primaries.map((p) => p.name).sort(), [
    'H1.pivot.reflector',
    'H2.pivot.reflector',
  ]);
  assert.equal(
    r.primaries.reduce((n, p) => n + p.samples, 0),
    500,
  );
  assert.equal(r.receiverXprimary.length, 2);
});

test('simulation: receiver maps', () => {
  const [r] = parseSimulation(fixture('simulation.txt'));
  assert.equal(r.maps.length, 1);
  const map = r.maps[0];
  assert.equal(map.title, 'tower.receiver');
  assert.equal(map.points.length % 3, 0);
  assert.ok(map.polygons.length > 0);
  assert.deepEqual(
    map.cellData.map((c) => c.name),
    ['Front_faces_Incoming_flux', 'Back_faces_Incoming_flux'],
  );
  for (const c of map.cellData) {
    assert.equal(c.components, 2);
    assert.equal(c.values.length, 2 * map.polygons.length);
  }
});

test('geometry: OBJ documents with per document indices', () => {
  const [{ sun, mesh }] = parseGeometry(fixture('geometry.obj'));
  assert.equal(sun.azimuth, 180);
  const names = mesh.groups.map((g) => g.name);
  assert.ok(names.includes('tower'));
  assert.ok(names.includes('control_room'));
  const nVertices = mesh.vertices.length / 3;
  for (const g of mesh.groups) {
    assert.equal(g.faces.length % 3, 0);
    for (const id of g.faces) assert.ok(id >= 0 && id < nVertices, `${g.name}: ${id}`);
  }
  // The control room is a 8 x 6 x 4 box translated to (-20, -10, 0).
  const room = mesh.groups.find((g) => g.name === 'control_room');
  const xs = room.faces.map((id) => mesh.vertices[3 * id]);
  assert.equal(Math.min(...xs), -20);
  assert.equal(Math.max(...xs), -12);
});

test('OBJ: standard global indices', () => {
  const mesh = parseObj(
    'g a\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\ng b\nv 0 0 1\nv 1 0 1\nv 0 1 1\nf 4 5 6\n',
  );
  assert.deepEqual(
    mesh.groups.map((g) => g.faces),
    [
      [0, 1, 2],
      [3, 4, 5],
    ],
  );
});

test('paths: polylines and path types', () => {
  const [{ paths }] = parsePaths(fixture('paths.vtk'));
  assert.equal(paths.lines.length, 5);
  const types = paths.cellData.find((c) => c.name === 'Radiative_path_type');
  assert.equal(types.values.length, 5);
  assert.equal(paths.lookupTables.path_type.length, 5);
});

test('rendering: one PPM per sun direction', () => {
  const images = parseRendering(fixture('render.ppm', 'latin1'));
  assert.equal(images.length, 2);
  for (const { image } of images) {
    assert.equal(image.width, 8);
    assert.equal(image.height, 6);
    assert.equal(image.rgba.length, 8 * 6 * 4);
  }
});

test('PPM: binary P6', () => {
  const img = parsePpm(`P6\n# comment\n2 1\n255\n${String.fromCharCode(255, 0, 0, 0, 128, 255)}`);
  assert.deepEqual([...img.rgba], [255, 0, 0, 255, 0, 128, 255, 255]);
});

test('simulation: sun positions from a location and times (-L, -T)', () => {
  const results = parseSimulation(fixture('simulation-time.txt'));
  assert.deepEqual(
    results.map((r) => r.sun.time),
    ['2026-06-21T08:00:00', '2026-06-21T12:00:00', '2026-06-21T02:00:00'],
  );
  const noon = results[1].sun;
  assert.deepEqual(noon.location, { latitude: 43.605, longitude: 1.445 });
  // Toulouse, June solstice, 12:00 UTC (solar noon ~11:54 UTC): the sun is
  // just past south, near its maximum elevation 90 - 43.6 + 23.44 = 69.84°.
  assert.ok(Math.abs(noon.elevation - 69.82) < 0.01, `${noon.elevation}`);
  assert.ok(Math.abs(noon.compass - 182.63) < 0.01, `${noon.compass}`);
  // 08:00 UTC, by hand: hour angle -59°, declination 23.44° give
  // sin(el) = sin(lat) sin(dec) + cos(lat) cos(dec) cos(H) -> el = 38.06°,
  // cos(Az) = (sin(dec) - sin(el) sin(lat)) / (cos(el) cos(lat)) -> Az = 92.7°.
  const morning = results[0].sun;
  assert.ok(Math.abs(morning.elevation - 38.06) < 0.1, `${morning.elevation}`);
  assert.ok(Math.abs(morning.compass - 92.7) < 0.3, `${morning.compass}`);
  assert.ok(results[2].sun.elevation < 0, 'night: below the horizon');
  // Same blocks as with -D: results and maps parse.
  assert.ok(results[1].global.potentialFlux.E > 0);
  assert.equal(results[1].maps.length, 1);
  assert.equal(sunSlug(noon), '2026-06-21T12-00-00');
  assert.match(
    sunLabel(noon),
    /^2026-06-21 12:00:00 UTC \(elevation 69\.82°, azimuth 182\.63° from north\)$/,
  );
});

test('sun angles: -D convention and compass azimuth', () => {
  // -D 180,45 writes the vector (0.707107, 0, -0.707107).
  assert.deepEqual(sunAngles([0.707107, -8.65956e-17, -0.707107]), {
    azimuth: 180,
    elevation: 45,
    compass: 270,
  });
  const [first] = parseSimulation(fixture('simulation.txt'));
  assert.equal(first.sun.time, undefined);
  assert.equal(sunLabel(first.sun), '180°, 45°');
  assert.equal(sunSlug(first.sun), '180-45');
});

test('error locations: Solstice stderr (YAML errors)', () => {
  const errors = parseSolsticeErrors(fixture('solstice-errors.txt'));
  assert.equal(errors.length, 5); // the missing file has no location
  assert.deepEqual(errors[0], {
    file: 'tower-plant.yaml',
    line: 10,
    column: 5,
    message: 'did not find expected key.',
    by: [],
  });
  assert.equal(errors[2].message, "invalid floating point number `abc'.");
  assert.deepEqual(errors[2].by, [
    { file: 'tower-plant.yaml', line: 9, column: 5 },
    { file: 'tower-plant.yaml', line: 8, column: 3 },
  ]);
  assert.equal(errors[3].column, 1);
  assert.equal(errors[4].file, 'r.yaml');
  assert.deepEqual(parseSolsticeErrors("Could not open `x.yaml'.\n"), []);
  // Paths with directories, Windows line endings.
  assert.equal(parseSolsticeErrors('geom/a.yaml:3:7: oops.\r\n')[0].file, 'geom/a.yaml');
});
