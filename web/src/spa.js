// NREL Solar Position Algorithm (SPA): Reda, I., Andreas, A., "Solar position
// algorithm for solar radiation applications", Solar Energy 76 (2004) 577-589,
// revised NREL/TP-560-34302 (2008). Uncertainty ±0.0003° from -2000 to 6000
// when UT1 and ΔT are known. Written from the paper (section and equation
// numbers below); periodic terms in spa-tables.js. Pure, no DOM.
import {
  B0,
  B1,
  L0,
  L1,
  L2,
  L3,
  L4,
  L5,
  NUTATION_ABCD,
  NUTATION_Y,
  R0,
  R1,
  R2,
  R3,
  R4,
} from './spa-tables.js';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const mod360 = (x) => ((x % 360) + 360) % 360;

/** Σ A cos(B + C x) of a table of periodic terms. */
function series(table, x) {
  let sum = 0;
  for (const [a, b, c] of table) sum += a * Math.cos(b + c * x);
  return sum;
}

/** Polynomial in x of the series of several tables: Σ_i series(T_i) x^i. */
function seriesPolynomial(tables, x) {
  let sum = 0;
  let power = 1;
  for (const table of tables) {
    sum += series(table, x) * power;
    power *= x;
  }
  return sum;
}

/**
 * ΔT = TT - UT1 in seconds: polynomial expressions of Espenak and Meeus
 * (NASA, Five Millennium Canon of Solar Eclipses), 1986 onwards. A few
 * seconds of error move the sun by less than 0.0001°.
 */
export function deltaT(year) {
  const t = year - 2000;
  if (year < 1986) return -20 + 32 * ((year - 1820) / 100) ** 2;
  if (year < 2005) {
    return (
      63.86 +
      0.3345 * t -
      0.060374 * t ** 2 +
      0.0017275 * t ** 3 +
      0.000651814 * t ** 4 +
      0.00002373599 * t ** 5
    );
  }
  if (year < 2050) return 62.92 + 0.32217 * t + 0.005589 * t ** 2;
  if (year < 2150) return -20 + 32 * ((year - 1820) / 100) ** 2 - 0.5628 * (2150 - year);
  return -20 + 32 * ((year - 1820) / 100) ** 2;
}

/**
 * Topocentric sun position.
 *
 * @param {object} p
 * @param {Date} p.date UTC instant (UTC is taken as UT1 shifted by deltaUT1)
 * @param {number} p.latitude degrees, north positive
 * @param {number} p.longitude degrees, east positive
 * @param {number} [p.elevation=0] observer altitude, m
 * @param {number} [p.pressure=1013.25] mean annual local pressure, hPa (refraction)
 * @param {number} [p.temperature=15] mean annual local temperature, °C (refraction)
 * @param {number} [p.deltaUT1=0] UT1 - UTC, s (|ΔUT1| < 0.9 s, IERS Bulletin A)
 * @param {number} [p.deltaT] TT - UT1, s (default: deltaT(year))
 * @returns {{zenith: number, elevation: number, azimuth: number, details: object}}
 *   angles in degrees; azimuth from north, eastward; elevation with refraction.
 */
export function solarPosition({
  date,
  latitude,
  longitude,
  elevation = 0,
  pressure = 1013.25,
  temperature = 15,
  deltaUT1 = 0,
  deltaT: dT,
}) {
  const year = date.getUTCFullYear() + (date.getUTCMonth() + 0.5) / 12;
  const deltaTs = dT ?? deltaT(year);

  // 3.1 Julian day, century, millennium (UT1 then ephemeris time).
  const jd = (date.getTime() + deltaUT1 * 1000) / 86400000 + 2440587.5;
  const jde = jd + deltaTs / 86400;
  const jc = (jd - 2451545) / 36525;
  const jce = (jde - 2451545) / 36525;
  const jme = jce / 10;

  // 3.2 Earth heliocentric longitude, latitude (degrees) and radius vector (AU).
  const L = mod360((seriesPolynomial([L0, L1, L2, L3, L4, L5], jme) / 1e8) * DEG);
  const B = (seriesPolynomial([B0, B1], jme) / 1e8) * DEG;
  const R = seriesPolynomial([R0, R1, R2, R3, R4], jme) / 1e8;

  // 3.3 Geocentric longitude and latitude.
  const theta = mod360(L + 180);
  const beta = -B;

  // 3.4 Nutation in longitude and obliquity.
  const x = [
    297.85036 + 445267.11148 * jce - 0.0019142 * jce ** 2 + jce ** 3 / 189474,
    357.52772 + 35999.05034 * jce - 0.0001603 * jce ** 2 - jce ** 3 / 300000,
    134.96298 + 477198.867398 * jce + 0.0086972 * jce ** 2 + jce ** 3 / 56250,
    93.27191 + 483202.017538 * jce - 0.0036825 * jce ** 2 + jce ** 3 / 327270,
    125.04452 - 1934.136261 * jce + 0.0020708 * jce ** 2 + jce ** 3 / 450000,
  ];
  let dPsi = 0;
  let dEps = 0;
  for (let i = 0; i < NUTATION_Y.length; i += 1) {
    const y = NUTATION_Y[i];
    const arg = (y[0] * x[0] + y[1] * x[1] + y[2] * x[2] + y[3] * x[3] + y[4] * x[4]) * RAD;
    const [a, b, c, d] = NUTATION_ABCD[i];
    dPsi += (a + b * jce) * Math.sin(arg);
    dEps += (c + d * jce) * Math.cos(arg);
  }
  dPsi /= 36000000;
  dEps /= 36000000;

  // 3.5 True obliquity of the ecliptic.
  const U = jme / 10;
  const eps0 =
    84381.448 -
    4680.93 * U -
    1.55 * U ** 2 +
    1999.25 * U ** 3 -
    51.38 * U ** 4 -
    249.67 * U ** 5 -
    39.05 * U ** 6 +
    7.12 * U ** 7 +
    27.87 * U ** 8 +
    5.79 * U ** 9 +
    2.45 * U ** 10;
  const eps = eps0 / 3600 + dEps;

  // 3.6-3.7 Aberration correction, apparent sun longitude.
  const dTau = -20.4898 / (3600 * R);
  const lambda = theta + dPsi + dTau;

  // 3.8 Apparent sidereal time at Greenwich.
  const nu0 = mod360(
    280.46061837 + 360.98564736629 * (jd - 2451545) + 0.000387933 * jc ** 2 - jc ** 3 / 38710000,
  );
  const nu = nu0 + dPsi * Math.cos(eps * RAD);

  // 3.9-3.10 Geocentric right ascension and declination.
  const [lr, er, br] = [lambda * RAD, eps * RAD, beta * RAD];
  const alpha = mod360(
    Math.atan2(Math.sin(lr) * Math.cos(er) - Math.tan(br) * Math.sin(er), Math.cos(lr)) * DEG,
  );
  const delta =
    Math.asin(Math.sin(br) * Math.cos(er) + Math.cos(br) * Math.sin(er) * Math.sin(lr)) * DEG;

  // 3.11 Observer local hour angle.
  const H = mod360(nu + longitude - alpha);

  // 3.12 Topocentric right ascension, declination (parallax).
  const xi = (8.794 / (3600 * R)) * RAD;
  const phi = latitude * RAD;
  const u = Math.atan(0.99664719 * Math.tan(phi));
  const xt = Math.cos(u) + (elevation / 6378140) * Math.cos(phi);
  const yt = 0.99664719 * Math.sin(u) + (elevation / 6378140) * Math.sin(phi);
  const [hr, dr] = [H * RAD, delta * RAD];
  const dAlpha = Math.atan2(
    -xt * Math.sin(xi) * Math.sin(hr),
    Math.cos(dr) - xt * Math.sin(xi) * Math.cos(hr),
  );
  const deltaP = Math.atan2(
    (Math.sin(dr) - yt * Math.sin(xi)) * Math.cos(dAlpha),
    Math.cos(dr) - xt * Math.sin(xi) * Math.cos(hr),
  );

  // 3.13 Topocentric local hour angle.
  const hp = hr - dAlpha;

  // 3.14 Topocentric zenith angle, with refraction when the sun is above
  // the horizon (sun radius 0.26667° + refraction at the horizon 0.5667°).
  const e0 =
    Math.asin(Math.sin(phi) * Math.sin(deltaP) + Math.cos(phi) * Math.cos(deltaP) * Math.cos(hp)) *
    DEG;
  const dE =
    e0 >= -(0.26667 + 0.5667)
      ? (pressure / 1010) *
        (283 / (273 + temperature)) *
        (1.02 / (60 * Math.tan((e0 + 10.3 / (e0 + 5.11)) * RAD)))
      : 0;
  const e = e0 + dE;

  // 3.15 Topocentric azimuth: astronomers' (from south, westward), then from north, eastward.
  const gamma = mod360(
    Math.atan2(Math.sin(hp), Math.cos(hp) * Math.sin(phi) - Math.tan(deltaP) * Math.cos(phi)) * DEG,
  );
  const azimuth = mod360(gamma + 180);

  return {
    zenith: 90 - e,
    elevation: e,
    azimuth,
    details: {
      jd,
      L,
      B,
      R,
      theta,
      beta,
      dPsi,
      dEps,
      eps,
      lambda,
      nu,
      alpha,
      delta,
      H,
      e0,
      deltaT: deltaTs,
    },
  };
}

/**
 * Solstice -D direction for a sun position, with +X east and +Y north (the
 * frame of -L): the -D azimuth is counted from +X, counter-clockwise.
 */
export function solsticeDirection({ azimuth, elevation }) {
  return { azimuth: mod360(90 - azimuth), elevation };
}
