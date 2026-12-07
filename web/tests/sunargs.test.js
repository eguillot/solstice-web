// Unit tests of the sun positioning arguments (run panel -> solstice argv).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  directionArgs,
  firstSunArgs,
  locationTimeArgs,
  parseLocation,
  parseUtcTimes,
  sunOptionsIn,
} from '../src/sunargs.js';

test('sun args: directions', () => {
  assert.deepEqual(directionArgs('270,55; 180,45.5'), ['-D', '270,55', '-D', '180,45.5']);
  assert.throws(() => directionArgs('270'), /Invalid sun direction/);
  assert.throws(() => directionArgs('1.2.3,4'), /Invalid sun direction/);
  assert.throws(() => directionArgs(' '), /No sun direction/);
});

test('sun args: location and UTC times', () => {
  assert.equal(parseLocation(' 43.605, 1.445 '), '43.605,1.445');
  assert.throws(() => parseLocation('91,0'), /Invalid location/);
  assert.throws(() => parseLocation('0,181'), /Invalid location/);
  assert.deepEqual(parseUtcTimes('2026-06-21T08:00 2026-06-21T12:00:30'), [
    '2026-06-21T08:00:00',
    '2026-06-21T12:00:30',
  ]);
  const args = locationTimeArgs('43.605,1.445', '2026-06-21T08:00;2026-06-21T12:00', 'psa');
  assert.deepEqual(args, [
    '-A',
    'psa',
    '-L',
    '43.605,1.445',
    '-T',
    '2026-06-21T08:00:00',
    '-T',
    '2026-06-21T12:00:00',
  ]);
  assert.deepEqual(firstSunArgs(args), args.slice(0, 6));
  assert.deepEqual(firstSunArgs(['-D', '1,2', '-D', '3,4']), ['-D', '1,2']);
  assert.throws(() => locationTimeArgs('0,0', '2026-06-21T08:00', 'spa'), /Unknown algorithm/);
});

test('sun args: impossible dates and times are refused', () => {
  // Date.parse normalises these silently (to March 2 and to the next day).
  for (const t of [
    '2026-02-30T12:00',
    '2026-06-21T24:00',
    '2026-13-01T00:00',
    '2026-06-21T12:60',
  ]) {
    assert.throws(() => parseUtcTimes(t), /Invalid time/, t);
  }
  assert.deepEqual(parseUtcTimes('2028-02-29T23:59:59'), ['2028-02-29T23:59:59']); // leap year
  assert.throws(() => parseUtcTimes('2026-06-21 12:00'), /Invalid time/); // space splits: "12:00"
  assert.throws(() => parseUtcTimes(''), /No time/);
});

test('sun args: sun options left in the free options', () => {
  assert.deepEqual(sunOptionsIn(['-I', '950', '-t', '2']), []);
  assert.deepEqual(
    sunOptionsIn(['-L', '43.6,1.4', '-T2026-06-21T12:00:00', '-D', '1,2', '-A', 'psa']),
    ['-L', '-T', '-D', '-A'],
  );
});

test('sun args: SPA plan, night times left out, blocks annotated', async () => {
  const { spaPlan, annotateSpaBlocks, parseDeltaUT1 } = await import('../src/sunargs.js');
  const plan = spaPlan('43.605,1.445', '2026-06-21T02:00 2026-06-21T08:00 2026-06-21T12:00');
  assert.deepEqual(plan.night, ['2026-06-21T02:00:00']);
  assert.deepEqual(
    plan.suns.map((s) => s.time),
    ['2026-06-21T08:00:00', '2026-06-21T12:00:00'],
  );
  assert.equal(plan.args.length, 4);
  assert.equal(plan.args[0], '-D');
  // 12:00 UTC: just past south (compass ~182.6°) -> -D azimuth 90 - 182.6 + 360 ~ 267.4°.
  const [az, el] = plan.args[3].split(',').map(Number);
  assert.ok(Math.abs(az - 267.4) < 0.1 && Math.abs(el - 69.83) < 0.02, plan.args[3]);
  const blocks = [{ sun: { azimuth: az, elevation: el } }, { sun: {} }];
  annotateSpaBlocks(blocks, plan.suns.slice(1));
  assert.equal(blocks[0].sun.time, '2026-06-21T12:00:00');
  assert.equal(blocks[0].sun.algorithm, 'spa');
  assert.deepEqual(blocks[1].sun, {});
  assert.equal(parseDeltaUT1(''), 0);
  assert.equal(parseDeltaUT1('-0.25'), -0.25);
  assert.throws(() => parseDeltaUT1('1.2'), /ΔUT1/);
});
