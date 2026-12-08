#!/usr/bin/env node
// Check the sun positions Solstice computes with -L -T -A psa|meeus (Star-CEM,
// through the WebAssembly build) against JPL Horizons
// (web/tests/fixtures/sun-horizons.json, apparent positions without
// refraction: Star-CEM ignores refraction).
//
// - psa must stay within its expected accuracy.
// - meeus must show the known offset of Star-CEM 0.1 (docs/OPEN_QUESTIONS.md
//   Q8, not patched here: results match native Solstice): its sidereal time is
//   off by dH = 0.31362° + 2.3866e-5° per day since J2000, which moves the sun
//   by dH cos(declination), between 0.917 dH and dH. A Star-CEM upgrade that
//   fixes the bug fails this check, on purpose: then update Q8 and the UI.
// The South pole site is left out: 1 km from the pole, polar motion moves the
// local north by up to 1° (see web/tests/spa.test.js).
//
// Usage: node tests/sun-position.mjs   (after wasm/build.sh; run by tests/reference.sh)
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { splitBySun, sunAngles } from '../web/src/parsers.js';

const execFileAsync = promisify(execFile);
const root = new URL('..', import.meta.url);
const examples = fileURLToPath(new URL('web/src/examples/', root));
const cli = fileURLToPath(new URL('wasm/solstice-node.mjs', root));
const { cases } = JSON.parse(
  readFileSync(new URL('web/tests/fixtures/sun-horizons.json', root), 'utf8'),
);
const MARGIN = 0.02; // degrees: accuracy of the methods themselves
const J2000 = Date.UTC(2000, 0, 1, 12);
const meeusOffset = (utc) => 0.31362 + (2.3866e-5 * (Date.parse(`${utc}Z`) - J2000)) / 86400000;
// [min, max] angle from Horizons, degrees, for a case.
const EXPECTED = {
  psa: () => [0, 0.015], // Blanco et al. 2020
  meeus: (c) => [0.917 * meeusOffset(c.utc) - MARGIN, meeusOffset(c.utc) + MARGIN],
};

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

// One invocation per site and algorithm (about 0.5 s per sun position), run
// as many at a time as there are cores; the results are checked in order.
const runs = Object.keys(EXPECTED).flatMap((algorithm) =>
  [...sites.values()].map((list) => ({ algorithm, list })),
);
async function solstice({ algorithm, list }) {
  const { latitude, longitude } = list[0];
  const args = [cli, '-t', '1', '-n', '1', '-A', algorithm, '-L', `${latitude},${longitude}`];
  for (const c of list) args.push('-T', c.utc);
  args.push('-R', 'tower-plant_receiver.yaml', 'tower-plant.yaml');
  const { stdout } = await execFileAsync('node', args, {
    cwd: examples,
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });
  return stdout;
}
const outputs = new Array(runs.length);
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(availableParallelism(), runs.length) }, async () => {
    while (next < runs.length) {
      const i = next++;
      outputs[i] = await solstice(runs[i]);
    }
  }),
);

let status = 0;
for (const [algorithm, expected] of Object.entries(EXPECTED)) {
  let [low, high] = [Infinity, 0];
  let recent = 0; // since 2020, the fitting period of the PSA coefficients
  const failures = [];
  runs.forEach(({ algorithm: a, list }, run) => {
    if (a !== algorithm) return;
    const blocks = splitBySun(outputs[run]);
    if (blocks.length !== list.length)
      throw new Error(`${blocks.length} blocks for ${list.length}`);
    blocks.forEach((block, i) => {
      const c = list[i];
      const { elevation, compass } = sunAngles(block.sun.vector);
      const angle = separation(compass, elevation, c.azimuth, c.airlessElevation);
      [low, high] = [Math.min(low, angle), Math.max(high, angle)];
      if (c.utc >= '2020') recent = Math.max(recent, angle);
      const [min, max] = expected(c);
      if (angle < min || angle > max) {
        failures.push(
          `${c.site} ${c.utc}: ${angle.toFixed(4)}° not in [${min.toFixed(4)}, ${max.toFixed(4)}]`,
        );
      }
    });
  });
  if (failures.length) status = 1;
  console.log(
    `${failures.length ? 'FAIL' : 'PASS'} sun position ${algorithm}: ` +
      `${low.toFixed(4)}° to ${high.toFixed(4)}° from Horizons (${recent.toFixed(4)}° at most since 2020)`,
  );
  for (const f of failures.slice(0, 5)) console.log(`  ${f}`);
}
process.exit(status);
