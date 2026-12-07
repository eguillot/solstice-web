#!/usr/bin/env node
// Reference sun positions from JPL Horizons (https://ssd.jpl.nasa.gov/horizons/)
// for web/tests/fixtures/sun-horizons.json, used by tests/spa.test.js.
// Horizons uses the JPL DE ephemeris and the measured Earth orientation; this
// script records, for random UTC instants, the topocentric apparent azimuth
// and elevation of the sun without refraction (APPARENT=AIRLESS), TDB - UTC,
// and UT1 - UTC from the IERS (finals2000A, Bulletin A values), so that the
// test feeds the SPA the same time scales.
//
//   NODE_USE_ENV_PROXY=1 node web/tests/make-horizons-fixture.mjs   # behind an HTTPS proxy
//   node web/tests/make-horizons-fixture.mjs
//
// Network: ssd.jpl.nasa.gov and datacenter.iers.org. Not run by npm test.
import { writeFileSync } from 'node:fs';

const HORIZONS = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const FINALS = 'https://datacenter.iers.org/data/latestVersion/finals.all.iau2000.txt';
const OUT = new URL('./fixtures/sun-horizons.json', import.meta.url);

const SITES = [
  // name, latitude, longitude (east positive), elevation m
  ['Toulouse', 43.605, 1.445, 150],
  ['Odeillo', 42.497, 2.035, 1580],
  ['Almeria PSA', 37.091, -2.358, 500],
  ['Golden', 39.742476, -105.1786, 1830.14],
  ['Ouarzazate', 30.99, -6.86, 1150],
  ['Atacama', -24.0, -69.9, 2500],
  ['Dunhuang', 40.06, 94.43, 1100],
  ['Equator', 0.0, 0.0, 0],
  ['Tromso', 69.65, 18.96, 10],
  ['Date line', -17.7, 179.9, 0],
  ['South pole', -89.99, 0.0, 2835],
];
const PER_SITE = 12;
const FROM = Date.UTC(1990, 0, 1);

// Deterministic pseudo-random numbers (mulberry32), so that a rerun asks
// Horizons for the same instants.
let seed = 20261207;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** finals2000A: MJD -> UT1 - UTC (s), measured ("I") values only. */
async function readFinals() {
  const text = await (await fetch(FINALS)).text();
  const dut1 = new Map();
  for (const line of text.split('\n')) {
    if (line[57] !== 'I') continue;
    dut1.set(Number(line.slice(7, 15)), Number(line.slice(58, 68)));
  }
  return dut1;
}

/** UT1 - UTC at a UTC instant, interpolated linearly between days. */
function interpolate(dut1, unixMs) {
  const mjd = unixMs / 86400000 + 40587;
  const d0 = Math.floor(mjd);
  const [a, b] = [dut1.get(d0), dut1.get(d0 + 1)];
  if (a === undefined || b === undefined) return null;
  if (Math.abs(b - a) > 0.5) return null; // leap second during the day: skip
  return a + (b - a) * (mjd - d0);
}

async function horizons(lat, lon, elevation, jds) {
  const params = new URLSearchParams({
    format: 'text',
    COMMAND: "'10'",
    MAKE_EPHEM: 'YES',
    EPHEM_TYPE: 'OBSERVER',
    CENTER: "'coord@399'",
    COORD_TYPE: 'GEODETIC',
    SITE_COORD: `'${lon},${lat},${elevation / 1000}'`,
    TLIST: `'${jds.map((jd) => jd.toFixed(9)).join("' '")}'`,
    TIME_TYPE: 'UT',
    QUANTITIES: "'4,30'",
    ANG_FORMAT: 'DEG',
    EXTRA_PREC: 'YES',
    APPARENT: 'AIRLESS',
    CSV_FORMAT: 'YES',
  });
  const text = await (await fetch(`${HORIZONS}?${params}`)).text();
  const eph = /\$\$SOE\n([\s\S]*?)\$\$EOE/.exec(text);
  if (!eph) throw new Error(`Horizons: ${text.slice(0, 2000)}`);
  const version = /Ephemeris \/ \S+ (.+?) Pasadena/.exec(text)?.[1]?.trim() ?? '';
  const eop = /EOP file\s*:\s*(\S+)/.exec(text)?.[1];
  const rows = eph[1]
    .trim()
    .split('\n')
    .map((line) => {
      const f = line.split(',').map((s) => s.trim());
      // date, solar presence, lunar presence, azimuth, elevation, TDB-UT
      return { azimuth: Number(f[3]), elevation: Number(f[4]), tdbMinusUt: Number(f[5]) };
    });
  if (rows.length !== jds.length)
    throw new Error(`Horizons: ${rows.length} rows for ${jds.length}`);
  return { rows, version, eop };
}

const dut1 = await readFinals();
const lastMeasured = Math.max(...dut1.keys());
const to = (lastMeasured - 1 - 40587) * 86400000;
const cases = [];
let source = '';
for (const [site, latitude, longitude, elevation] of SITES) {
  const instants = [];
  while (instants.length < PER_SITE) {
    const unix = Math.floor((FROM + random() * (to - FROM)) / 1000) * 1000;
    const d = interpolate(dut1, unix);
    if (d !== null) instants.push({ unix, deltaUT1: Number(d.toFixed(5)) });
  }
  instants.sort((a, b) => a.unix - b.unix); // Horizons returns TLIST in time order
  const { rows, version, eop } = await horizons(
    latitude,
    longitude,
    elevation,
    instants.map((i) => i.unix / 86400000 + 2440587.5),
  );
  source = `JPL Horizons API (${version}), EOP ${eop}; IERS finals2000A (tests/make-horizons-fixture.mjs)`;
  rows.forEach((r, k) => {
    const { unix, deltaUT1 } = instants[k];
    cases.push({
      site,
      utc: new Date(unix).toISOString().slice(0, 19),
      latitude,
      longitude,
      elevation,
      deltaUT1,
      // TT - UT1 = (TDB - UTC) - (UT1 - UTC), TDB - TT < 2 ms.
      deltaT: Number((r.tdbMinusUt - deltaUT1).toFixed(5)),
      azimuth: r.azimuth,
      airlessElevation: r.elevation,
    });
  });
}
writeFileSync(OUT, `${JSON.stringify({ source, cases }, null, 0)}\n`);
console.log(`${cases.length} cases written to ${OUT.pathname}`);
