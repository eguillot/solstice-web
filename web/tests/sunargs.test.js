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
  directionText,
  singleDirection,
} from '../src/sunargs.js';

test('sun args: directions', () => {
  assert.deepEqual(directionArgs('270,55; 180,45.5'), ['-D', '270,55', '-D', '180,45.5']);
  assert.throws(() => directionArgs('270'), /Invalid sun direction/);
  assert.throws(() => directionArgs('1.2.3,4'), /Invalid sun direction/);
  // Forms strtod reads, accepted before the Sun selector (old projects, links).
  assert.deepEqual(directionArgs('.5,90.'), ['-D', '.5,90.']);
  assert.deepEqual(directionArgs('0,-0.'), ['-D', '0,-0.']);
  // The range of solstice_args.c (AUD-25).
  assert.deepEqual(directionArgs('359.9,90;0,0'), ['-D', '359.9,90', '-D', '0,0']);
  assert.throws(() => directionArgs('270,-10'), /"270,-10": the elevation/);
  assert.throws(() => directionArgs('270,45;0,90.1'), /"0,90.1": the elevation/);
  assert.throws(() => directionArgs('360,10'), /"360,10": the azimuth/);
  assert.throws(() => directionArgs('-.5,10'), /the azimuth/);
  assert.throws(() => directionArgs('.,45'), /Invalid sun direction/);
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
  // Header angles as Solstice writes them (6 significant digits); a second
  // block (a -D left in Options) is not an SPA block.
  const header = (x) => Number(x.toPrecision(6));
  const blocks = [{ sun: { azimuth: header(az), elevation: header(el) } }, { sun: {} }];
  assert.equal(annotateSpaBlocks(blocks, plan.suns.slice(1)), 0);
  assert.equal(blocks[0].sun.time, '2026-06-21T12:00:00');
  assert.equal(blocks[0].sun.algorithm, 'spa, refraction');
  assert.deepEqual(blocks[1].sun, {});
  // Blocks in another order than the -D options are left as they are.
  const swapped = plan.suns.map((s) => {
    const [a, e] = s.direction.split(',').map(Number);
    return { sun: { azimuth: header(a), elevation: header(e) } };
  });
  swapped.reverse();
  assert.equal(annotateSpaBlocks(swapped, plan.suns), 2);
  assert.equal(swapped[0].sun.time, undefined);
  // Without refraction: the geometric sun, lower; the same night times here.
  const geometric = spaPlan('43.605,1.445', '2026-06-21T12:00', { refraction: false });
  const lower = Number(geometric.args[1].split(',')[1]);
  assert.ok(el - lower > 0.005 && el - lower < 0.01, `${el} - ${lower}`);
  assert.equal(geometric.suns[0].refraction, false);
  assert.equal(parseDeltaUT1(''), 0);
  assert.equal(parseDeltaUT1('-0.25'), -0.25);
  assert.throws(() => parseDeltaUT1('1.2'), /ΔUT1/);
});

test('sun args: times in a time zone', async () => {
  const { annotateLocalTimes, locationTimeArgs, parseLocalTimes, spaPlan } =
    await import('../src/sunargs.js');
  const { sunLabel } = await import('../src/parsers.js');
  const paris = parseLocalTimes('2026-06-21T14:00 2026-12-21T13:00', 'Europe/Paris');
  assert.deepEqual(paris, {
    zone: 'Europe/Paris',
    times: [
      { local: '2026-06-21T14:00:00', utc: '2026-06-21T12:00:00' },
      { local: '2026-12-21T13:00:00', utc: '2026-12-21T12:00:00' },
    ],
  });
  assert.deepEqual(locationTimeArgs('43.605,1.445', '2026-06-21T14:00', 'psa', 'UTC+2'), [
    '-A',
    'psa',
    '-L',
    '43.605,1.445',
    '-T',
    '2026-06-21T12:00:00',
  ]);
  // The SPA gets the same instants as in UTC.
  assert.deepEqual(
    spaPlan('43.605,1.445', '2026-06-21T14:00', { timeZone: 'Europe/Paris' }).args,
    spaPlan('43.605,1.445', '2026-06-21T12:00').args,
  );
  // Blocks get their local time back, matched on their UTC time.
  const blocks = [
    { sun: { time: '2026-12-21T12:00:00', elevation: 23, compass: 181 } },
    { sun: { time: '2026-06-21T12:00:00', elevation: 69.8, compass: 182.6 } },
    { sun: { azimuth: 180, elevation: 45 } },
  ];
  annotateLocalTimes(blocks, paris);
  assert.deepEqual(blocks[0].sun.local, { time: '2026-12-21T13:00:00', zone: 'Europe/Paris' });
  assert.equal(blocks[2].sun.local, undefined);
  assert.equal(
    sunLabel(blocks[1].sun),
    '2026-06-21 14:00:00 Europe/Paris (12:00:00 UTC, elevation 69.80°, azimuth 182.60° from north)',
  );
  // In UTC, nothing changes.
  const utc = [{ sun: { time: '2026-06-21T12:00:00' } }];
  annotateLocalTimes(utc, parseLocalTimes('2026-06-21T12:00'));
  assert.equal(utc[0].sun.local, undefined);
  assert.throws(() => parseLocalTimes('2026-03-29T02:30', 'Europe/Paris'), /does not exist/);
});

test('sun args: UTC times saved with a project', async () => {
  const { parseSavedUtcTimes, pinnedLocalTimes, spaPlan } = await import('../src/sunargs.js');
  assert.deepEqual(parseSavedUtcTimes('2026-06-21T12:00:00 2026-12-21T12:00:00'), [
    '2026-06-21T12:00:00',
    '2026-12-21T12:00:00',
  ]);
  // Untrusted (share links): validated like typed times.
  for (const bad of ['2026-13-45T99:00:00', '2026-06-21T12:00', '1;2', '', 42]) {
    assert.throws(() => parseSavedUtcTimes(bad), undefined, String(bad));
  }
  // Same rules: nothing to report.
  const same = pinnedLocalTimes('2026-06-21T14:00', 'Europe/Paris', ['2026-06-21T12:00:00']);
  assert.equal(same.rules, null);
  // Other rules (simulated): the saved instants are used, the difference reported.
  const other = pinnedLocalTimes('2026-06-21T14:00', 'Europe/Paris', ['2026-06-21T13:00:00']);
  assert.deepEqual(other.times, [{ local: '2026-06-21T14:00:00', utc: '2026-06-21T13:00:00' }]);
  assert.deepEqual(other.rules, { utc: ['2026-06-21T12:00:00'] });
  // A local time the current rules skip (clocks put forward) still runs with
  // its saved instant.
  const skipped = pinnedLocalTimes('2026-03-29T02:30', 'Europe/Paris', ['2026-03-29T00:30:00']);
  assert.deepEqual(skipped.times, [{ local: '2026-03-29T02:30:00', utc: '2026-03-29T00:30:00' }]);
  assert.match(skipped.rules.error, /does not exist/);
  assert.equal(skipped.zone, 'Europe/Paris');
  const plan = spaPlan('43.605,1.445', '2026-03-29T02:30', { parsed: skipped });
  assert.deepEqual(plan.night, ['2026-03-29T00:30:00']); // night in Toulouse, but computed
  // A saved list that does not match the times is not used.
  const mismatch = pinnedLocalTimes('2026-06-21T14:00 2026-06-21T15:00', 'Europe/Paris', [
    '2026-06-21T13:00:00',
  ]);
  assert.equal(mismatch.times[0].utc, '2026-06-21T12:00:00');
});

test('sunargs: the single direction of -D arguments', () => {
  assert.deepEqual(singleDirection(directionArgs('270,55')), { azimuth: 270, elevation: 55 });
  assert.deepEqual(singleDirection(directionArgs('0.,.5')), { azimuth: 0, elevation: 0.5 });
  // Several directions, or none in the arguments (computed by Solstice).
  assert.equal(singleDirection(directionArgs('270,55;200,30')), null);
  assert.equal(singleDirection(['-A', 'psa', '-L', '43,1', '-T', '2026-06-21T12:00:00']), null);
  // Out of the bounds of -D.
  for (const d of ['360,10', '-1,10', '10,-1', '10,91']) {
    assert.equal(singleDirection(['-D', d]), null, d);
  }
});

test('sunargs: a direction written as the Directions field reads it', () => {
  assert.equal(directionText({ azimuth: 270, elevation: 55.5 }), '270,55.5');
  for (const sun of [
    { azimuth: 0, elevation: 90 },
    { azimuth: 1e-7, elevation: 1.5e-9 },
    { azimuth: 359.99999999, elevation: 0.1 },
  ]) {
    assert.deepEqual(singleDirection(directionArgs(directionText(sun))), sun);
  }
});
