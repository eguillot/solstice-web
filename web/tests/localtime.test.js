// Unit tests of local times and solar noon (src/localtime.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  localToUtc,
  parseTimeZone,
  solarNoon,
  solarNoons,
  utcToLocal,
  zoneOffset,
} from '../src/localtime.js';

test('localtime: time zones as typed', () => {
  for (const text of ['', ' UTC ', 'utc', 'Z', 'GMT', 'UTC+0', '+00:00']) {
    assert.equal(parseTimeZone(text).kind, 'utc', text);
  }
  assert.deepEqual(parseTimeZone('UTC+2'), { kind: 'offset', minutes: 120, label: 'UTC+02:00' });
  assert.deepEqual(parseTimeZone('-05:30'), {
    kind: 'offset',
    minutes: -330,
    label: 'UTC-05:30',
  });
  assert.equal(parseTimeZone('+0545').minutes, 345);
  assert.deepEqual(parseTimeZone('Europe/Paris'), {
    kind: 'iana',
    zone: 'Europe/Paris',
    label: 'Europe/Paris',
  });
  assert.throws(() => parseTimeZone('UTC+15'), /offset/);
  assert.throws(() => parseTimeZone('+02:75'), /offset/);
  assert.throws(() => parseTimeZone('Mars/Olympus'), /Unknown time zone/);
});

test('localtime: local wall-clock times to UTC and back', () => {
  const paris = parseTimeZone('Europe/Paris');
  assert.equal(localToUtc('2026-06-21T14:00:00', paris), '2026-06-21T12:00:00'); // CEST
  assert.equal(localToUtc('2026-12-21T13:00:00', paris), '2026-12-21T12:00:00'); // CET
  assert.equal(localToUtc('2026-06-21T06:30:00', parseTimeZone('-05:30')), '2026-06-21T12:00:00');
  assert.equal(zoneOffset(parseTimeZone('America/New_York'), Date.UTC(2026, 6, 1)), -240);
  // 2026-03-29: clocks go from 02:00 to 03:00 in Paris.
  assert.throws(() => localToUtc('2026-03-29T02:30:00', paris), /does not exist/);
  assert.equal(localToUtc('2026-03-29T03:30:00', paris), '2026-03-29T01:30:00');
  // 2026-10-25: 02:00-03:00 happens twice; the first one (still CEST).
  assert.equal(localToUtc('2026-10-25T02:30:00', paris), '2026-10-25T00:30:00');
  assert.equal(utcToLocal('2026-10-25T01:30:00', paris), '2026-10-25T02:30:00'); // second, CET
  // Across the date line.
  const kiritimati = parseTimeZone('Pacific/Kiritimati'); // UTC+14
  assert.equal(localToUtc('2026-01-01T08:00:00', kiritimati), '2025-12-31T18:00:00');
  assert.equal(utcToLocal('2025-12-31T18:00:00', kiritimati), '2026-01-01T08:00:00');
});

test('localtime: solar noon against pvlib (transit_sunrise_sunset)', () => {
  // pvlib 0.16.1 pvlib.spa.transit_sunrise_sunset, ΔT = 69 s.
  const cases = [
    [43.605, 1.445, '2026-06-21', '2026-06-21T11:56:02.20Z'],
    [43.605, 1.445, '2026-12-21', '2026-12-21T11:52:16.91Z'],
    [39.742476, -105.1786, '2003-10-17', '2003-10-17T18:46:04.97Z'], // NREL report: 11:46:04.97 UTC-7
    [-17.7, 179.9, '2026-03-20', '2026-03-20T00:07:58.90Z'],
    [69.65, 18.96, '2026-06-21', '2026-06-21T10:45:57.97Z'],
    [-24.0, -69.9, '2026-11-03', '2026-11-03T16:23:09.22Z'],
  ];
  for (const [lat, lon, day, expected] of cases) {
    const noon = solarNoon(Date.parse(`${day}T00:00:00Z`), lat, lon);
    assert.ok(
      Math.abs(noon - Date.parse(expected)) <= 1000,
      `${day} ${lat},${lon}: ${new Date(noon).toISOString()}`,
    );
  }
});

test('localtime: solar noon of each local date', () => {
  const paris = parseTimeZone('Europe/Paris');
  assert.deepEqual(
    solarNoons(
      ['2026-06-21T08:00:00', '2026-06-21T14:00:00', '2026-12-21T09:00:00'],
      paris,
      43.605,
      1.445,
    ),
    ['2026-06-21T13:56:02', '2026-12-21T12:52:17'],
  );
  // East of the date line in a UTC-12 zone, and in UTC: still on the date asked.
  const [noon] = solarNoons(['2026-03-20T00:00:00'], parseTimeZone('UTC'), -17.7, 179.9);
  assert.equal(noon.slice(0, 10), '2026-03-20');
  const [west] = solarNoons(['2026-03-20T00:00:00'], parseTimeZone('UTC-12'), -17.7, -179.9);
  assert.equal(west.slice(0, 10), '2026-03-20');
});
