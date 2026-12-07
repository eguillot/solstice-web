// Unit tests of the NREL SPA implementation (src/spa.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deltaT, solarPosition, solsticeDirection } from '../src/spa.js';

const close = (actual, expected, eps, what) =>
  assert.ok(Math.abs(actual - expected) <= eps, `${what}: ${actual} vs ${expected}`);
const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

test('spa: test case of the paper (Reda & Andreas, NREL/TP-560-34302, table A5.1)', () => {
  // 2003-10-17 12:30:30 local time, UTC-7, Golden (Colorado).
  const {
    zenith,
    azimuth,
    details: d,
  } = solarPosition({
    date: new Date(Date.UTC(2003, 9, 17, 19, 30, 30)),
    latitude: 39.742476,
    longitude: -105.1786,
    elevation: 1830.14,
    pressure: 820,
    temperature: 11,
    deltaT: 67,
  });
  // Every intermediate value to the precision printed in the paper.
  close(d.jd, 2452930.312847, 1e-6, 'JD');
  close(d.L, 24.0182616917, 1e-10, 'L');
  close(d.B, -0.0001011219, 1e-10, 'B');
  close(d.R, 0.9965422974, 1e-10, 'R');
  close(d.theta, 204.0182616917, 1e-10, 'Θ');
  close(d.dPsi, -0.0039984, 1e-8, 'Δψ');
  close(d.dEps, 0.00166657, 1e-8, 'Δε');
  close(d.eps, 23.440465, 1e-6, 'ε');
  close(d.lambda, 204.0085519281, 1e-10, 'λ');
  close(d.alpha, 202.22741, 1e-5, 'α');
  close(d.delta, -9.31434, 1e-5, 'δ');
  close(d.H, 11.1059, 1e-5, 'H');
  close(zenith, 50.11162, 1e-5, 'zenith');
  close(azimuth, 194.34024, 1e-5, 'azimuth');
});

test('spa: agrees with pvlib on 440 random cases (11 sites, 2000-2050)', () => {
  const { cases } = JSON.parse(readFileSync(new URL('fixtures/spa-pvlib.json', import.meta.url)));
  assert.equal(cases.length, 440);
  let worst = 0;
  for (const c of cases) {
    const p = solarPosition({ ...c, date: new Date(c.unix * 1000) });
    const err = Math.max(
      Math.abs(p.zenith - c.zenith),
      Math.abs(p.elevation - c.apparentElevation),
      // The azimuth is undefined at the poles and ill-conditioned near the zenith.
      Math.abs(c.latitude) < 89.9 && c.zenith > 0.01 ? angleDiff(p.azimuth, c.azimuth) : 0,
    );
    worst = Math.max(worst, err);
    assert.ok(err < 1e-7, `${c.site} ${new Date(c.unix * 1000).toISOString()}: ${err}°`);
  }
  assert.ok(worst < 1e-7, `worst ${worst}°`);
});

test('spa: agrees with JPL Horizons on 132 cases (11 sites, 1990-2026)', () => {
  // Horizons (JPL DE ephemeris, measured Earth orientation), apparent
  // topocentric position without refraction, made by make-horizons-fixture.mjs.
  // The SPA gets the same time scales: measured UT1 - UTC (IERS) and TT - UT1.
  const { cases } = JSON.parse(
    readFileSync(new URL('./fixtures/sun-horizons.json', import.meta.url), 'utf8'),
  );
  assert.equal(cases.length, 132);
  const R = Math.PI / 180;
  for (const c of cases) {
    const p = solarPosition({
      date: new Date(`${c.utc}Z`),
      latitude: c.latitude,
      longitude: c.longitude,
      elevation: c.elevation,
      deltaUT1: c.deltaUT1,
      deltaT: c.deltaT,
    });
    const what = `${c.site} ${c.utc}`;
    close(p.details.e0, c.airlessElevation, 3e-4, `${what} elevation`);
    // 1 km from the South pole, polar motion (about 10 m, in Horizons, not in
    // the SPA) turns the local north by up to 1°: elevation only there.
    if (Math.abs(c.latitude) > 89) continue;
    // Angle on the sky between both directions.
    const [e1, e2] = [p.details.e0 * R, c.airlessElevation * R];
    const cos =
      Math.sin(e1) * Math.sin(e2) +
      Math.cos(e1) * Math.cos(e2) * Math.cos((p.azimuth - c.azimuth) * R);
    const separation = Math.acos(Math.min(1, cos)) / R;
    assert.ok(separation <= 6e-4, `${what}: ${separation}° from Horizons`);
  }
});

test('spa: ΔT model (Espenak & Meeus polynomials)', () => {
  close(deltaT(2000.5), 64.0, 0.1, '2000');
  close(deltaT(2010.5), 66.9, 0.1, '2010');
  close(deltaT(2026.5), 75.4, 0.1, '2026'); // the polynomial; measured ΔT is ~69 s
  // Every segment, against pvlib.spa.calculate_deltat(year, 1) (pvlib 0.16.1).
  const pvlib = {
    1650: 50.1332,
    1750: 13.376,
    1830: 7.655,
    1880: -5.0173,
    1910: 10.4454,
    1930: 24.1308,
    1950: 29.087,
    1970: 40.2347,
    1985: 54.3664,
    1995: 60.8294,
    2010: 66.7187,
    2030: 77.6426,
    2100: 202.8381,
    2200: 442.1813,
  };
  for (const [year, value] of Object.entries(pvlib)) {
    close(deltaT(Number(year) + 1 / 24), value, 1e-4, year); // mid-January
  }
});

test('spa: Solstice -D direction (+X east, +Y north)', () => {
  assert.deepEqual(solsticeDirection({ azimuth: 180, elevation: 60 }), {
    azimuth: 270,
    elevation: 60,
  });
  assert.deepEqual(solsticeDirection({ azimuth: 90, elevation: 10 }), {
    azimuth: 0,
    elevation: 10,
  });
  assert.deepEqual(solsticeDirection({ azimuth: 0, elevation: 10 }), {
    azimuth: 90,
    elevation: 10,
  });
  assert.deepEqual(solsticeDirection({ azimuth: 270, elevation: 10 }), {
    azimuth: 180,
    elevation: 10,
  });
});
