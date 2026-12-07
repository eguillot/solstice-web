#!/usr/bin/env node
// Check the sun positions Solstice computes with -L -T -A psa|meeus (Star-CEM,
// through the WebAssembly build) against JPL Horizons
// (web/tests/fixtures/sun-horizons.json, apparent positions without
// refraction: Star-CEM ignores refraction). Reports the largest angle between
// both directions per algorithm and fails above the expected accuracy.
// The South pole site is left out: 1 km from the pole, polar motion moves the
// local north by up to 1° (see web/tests/spa.test.js).
//
// Usage: node tests/sun-position.mjs   (after wasm/build.sh; run by tests/reference.sh)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { splitBySun, sunAngles } from '../web/src/parsers.js';

const root = new URL('..', import.meta.url);
const examples = fileURLToPath(new URL('web/src/examples/', root));
const cli = fileURLToPath(new URL('wasm/solstice-node.mjs', root));
const { cases } = JSON.parse(
  readFileSync(new URL('web/tests/fixtures/sun-horizons.json', root), 'utf8'),
);
// Expected accuracy, degrees: psa (Blanco et al. 2020), meeus (low accuracy
// method of Meeus, sidereal time patched: wasm/patches/star-cem.patch).
const TOLERANCE = { psa: 0.015, meeus: 0.02 };

const R = Math.PI / 180;
function separation(a1, e1, a2, e2) {
  const cos =
    Math.sin(e1 * R) * Math.sin(e2 * R) +
    Math.cos(e1 * R) * Math.cos(e2 * R) * Math.cos((a1 - a2) * R);
  return Math.acos(Math.min(1, cos)) / R;
}

const sites = new Map();
for (const c of cases) {
  if (Math.abs(c.latitude) > 89) continue;
  if (!sites.has(c.site)) sites.set(c.site, []);
  sites.get(c.site).push(c);
}

let status = 0;
for (const algorithm of Object.keys(TOLERANCE)) {
  let worst = { angle: 0 };
  let recent = 0; // since 2020, the fitting period of the PSA coefficients
  for (const list of sites.values()) {
    const { latitude, longitude } = list[0];
    const args = [cli, '-t', '1', '-n', '1', '-A', algorithm, '-L', `${latitude},${longitude}`];
    for (const c of list) args.push('-T', c.utc);
    args.push('-R', 'tower-plant_receiver.yaml', 'tower-plant.yaml');
    const out = execFileSync('node', args, { cwd: examples, encoding: 'utf8', maxBuffer: 1 << 26 });
    const blocks = splitBySun(out);
    if (blocks.length !== list.length)
      throw new Error(`${blocks.length} blocks for ${list.length}`);
    blocks.forEach((block, i) => {
      const c = list[i];
      const { elevation, compass } = sunAngles(block.sun.vector);
      const angle = separation(compass, elevation, c.azimuth, c.airlessElevation);
      if (angle > worst.angle) worst = { angle, site: c.site, utc: c.utc };
      if (c.utc >= '2020') recent = Math.max(recent, angle);
    });
  }
  const ok = worst.angle <= TOLERANCE[algorithm];
  if (!ok) status = 1;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} sun position ${algorithm}: at most ${worst.angle.toFixed(4)}° ` +
      `from Horizons (${worst.site} ${worst.utc}; tolerance ${TOLERANCE[algorithm]}°), ` +
      `${recent.toFixed(4)}° since 2020`,
  );
}
process.exit(status);
