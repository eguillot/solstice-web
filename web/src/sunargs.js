// Command line arguments positioning the sun (-D, or -A -L -T), built from
// the run panel inputs and validated before Solstice sees them. Pure
// functions, no DOM. See docs/sun-position.md.
import { localToUtc, parseTimeZone } from './localtime.js';
import { solarPosition, solsticeDirection } from './spa.js';

const splitList = (text) => text.split(/[;\s]+/).filter(Boolean);

// A decimal number as Solstice reads it with strtod: 90, 90., .5, -12.25.
const DECIMAL = String.raw`-?(?:\d+\.?\d*|\.\d+)`;
const DIRECTION_RE = new RegExp(`^${DECIMAL},${DECIMAL}$`);

/**
 * "az,el;az,el" -> ['-D', 'az,el', …]. Throws on a direction Solstice would
 * refuse: malformed, or out of its range.
 */
export function directionArgs(text) {
  const dirs = splitList(text);
  for (const d of dirs) {
    if (!DIRECTION_RE.test(d)) {
      throw new Error(`Invalid sun direction "${d}" (expected azimuth,elevation)`);
    }
    const [azimuth, elevation] = d.split(',').map(Number);
    if (!(azimuth >= 0 && azimuth < 360)) {
      throw new Error(`Invalid sun direction "${d}": the azimuth goes from 0 to less than 360°.`);
    }
    if (!(elevation >= 0 && elevation <= 90)) {
      throw new Error(`Invalid sun direction "${d}": the elevation goes from 0 to 90°.`);
    }
  }
  if (!dirs.length) throw new Error('No sun direction given.');
  return dirs.flatMap((d) => ['-D', d]);
}

/**
 * The sun of `-D` arguments holding a single direction Solstice accepts, as
 * { azimuth, elevation } in degrees; null otherwise (several directions, a
 * sun computed by Solstice from -A -L -T).
 */
export function singleDirection(args) {
  if (args.length !== 2 || args[0] !== '-D') return null;
  const [azimuth, elevation] = args[1].split(',').map(Number);
  const accepted = azimuth >= 0 && azimuth < 360 && elevation >= 0 && elevation <= 90;
  return accepted ? { azimuth, elevation } : null;
}

/**
 * Text of the Directions field for one direction, plain decimals: the inverse
 * of singleDirection (JavaScript writes 1e-7, which the field refuses).
 */
export function directionText({ azimuth, elevation }) {
  const plain = (n) => (/e/.test(String(n)) ? n.toFixed(20).replace(/\.?0+$/, '') : String(n));
  return `${plain(azimuth)},${plain(elevation)}`;
}

/** "lat,lon" in degrees, north and east positive. Throws when out of range. */
export function parseLocation(text) {
  const location = text.replace(/\s+/g, '');
  const m = new RegExp(`^(${DECIMAL}),(${DECIMAL})$`).exec(location);
  if (!m || Math.abs(Number(m[1])) > 90 || Math.abs(Number(m[2])) > 180) {
    throw new Error(
      `Invalid location "${text.trim()}" (expected latitude,longitude in degrees, e.g. 43.605,1.445)`,
    );
  }
  return location;
}

/**
 * Times "YYYY-MM-DDThh:mm[:ss]" (UTC, or wall-clock times read by
 * parseLocalTimes) separated by spaces or ";", returned as
 * "YYYY-MM-DDThh:mm:ss" (the format of -T). Impossible dates and times
 * (2026-02-30, 24:00) are refused: Date normalises them silently, so the
 * value must survive a round trip through toISOString().
 */
export function parseUtcTimes(text) {
  const times = splitList(text).map((t) => {
    const full = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t) ? `${t}:00` : t;
    const date = new Date(`${full}Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(full) ||
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 19) !== full
    ) {
      throw new Error(`Invalid time "${t}" (expected YYYY-MM-DDThh:mm[:ss])`);
    }
    return full;
  });
  if (!times.length) throw new Error('No time given (Times).');
  return times;
}

/**
 * Times typed in a time zone (see localtime.js parseTimeZone): returns
 * { zone, times: [{ local, utc }] }, in the order typed. `zone` is the label
 * of the time zone ("UTC", "UTC+02:00", "Europe/Paris").
 */
export function parseLocalTimes(text, timeZone = 'UTC') {
  const tz = parseTimeZone(timeZone);
  return {
    zone: tz.label,
    times: parseUtcTimes(text).map((local) => ({ local, utc: localToUtc(local, tz) })),
  };
}

/**
 * ['-A', algo, '-L', location, '-T', t1, '-T', t2, …]: Solstice computes the
 * positions. `parsed` (parseLocalTimes) may carry UTC times fixed elsewhere
 * (saved with a project).
 */
export function locationTimeArgs(
  location,
  times,
  algorithm,
  timeZone = 'UTC',
  parsed = parseLocalTimes(times, timeZone),
) {
  if (!['psa', 'meeus'].includes(algorithm)) throw new Error(`Unknown algorithm "${algorithm}"`);
  const args = ['-A', algorithm, '-L', parseLocation(location)];
  for (const t of parsed.times) args.push('-T', t.utc);
  return args;
}

/**
 * UTC times saved with a project or a share link ("t1 t2 …", untrusted):
 * validated like typed times. Returns the list, throws when invalid.
 */
export function parseSavedUtcTimes(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('No saved UTC times.');
  const times = parseUtcTimes(value);
  if (times.join(' ') !== value.trim()) throw new Error(`Invalid saved UTC times "${value}"`);
  return times;
}

/**
 * Times typed in a time zone, pinned to UTC times saved with the project
 * (repeatability: the instants sent to Solstice do not depend on this
 * browser's time zone rules). Same shape as parseLocalTimes, plus `rules`:
 * null when this browser's rules give the same UTC times, else
 * { utc: [...] } or { error } (a local time they skip, an unknown zone).
 * Falls back to parseLocalTimes when the saved list does not match the times.
 */
export function pinnedLocalTimes(text, timeZone, savedUtc) {
  const locals = parseUtcTimes(text);
  if (!Array.isArray(savedUtc) || savedUtc.length !== locals.length) {
    return { ...parseLocalTimes(text, timeZone), rules: null };
  }
  let rules = null;
  let zone = timeZone.trim();
  try {
    const parsed = parseLocalTimes(text, timeZone);
    zone = parsed.zone;
    const utc = parsed.times.map((t) => t.utc);
    if (utc.some((t, i) => t !== savedUtc[i])) rules = { utc };
  } catch (error) {
    rules = { error: error.message };
  }
  return { zone, times: locals.map((local, i) => ({ local, utc: savedUtc[i] })), rules };
}

/**
 * Give blocks positioned from times typed in a time zone their local time
 * back, in place: sun.local = { time, zone }, for each block whose UTC time
 * (sun.time) is one of `times` ([{ local, utc }]). Nothing to do in UTC.
 */
export function annotateLocalTimes(blocks, { zone, times }) {
  if (zone === 'UTC') return blocks;
  const byUtc = new Map(times.map((t) => [t.utc, t.local]));
  for (const block of blocks) {
    const local = block.sun?.time && byUtc.get(block.sun.time);
    if (local) block.sun.local = { time: local, zone };
  }
  return blocks;
}

/** Arguments for the first sun position only (geometry dump, paths). */
export function firstSunArgs(args) {
  return args[0] === '-D' ? args.slice(0, 2) : args.slice(0, 6);
}

/**
 * Sun options (-D, -L, -T, -A) found in free extra arguments, e.g. typed in
 * Options before the Sun selector existed. Solstice accepts them glued to
 * their value (-L43.6,1.4), as getopt does.
 */
export function sunOptionsIn(args) {
  const found = new Set();
  for (const arg of args) {
    const m = /^-([DLTA])/.exec(arg);
    if (m) found.add(`-${m[1]}`);
  }
  return [...found];
}

/** UT1 - UTC in seconds, |ΔUT1| < 0.9 s (IERS Bulletin A); empty means 0. */
export function parseDeltaUT1(text) {
  const value = text.trim() === '' ? 0 : Number(text);
  if (!Number.isFinite(value) || Math.abs(value) > 0.9) {
    throw new Error(`Invalid ΔUT1 "${text}" (expected seconds in [-0.9, 0.9])`);
  }
  return value;
}

/**
 * Sun positions computed in the app with the NREL SPA (spa.js), passed to
 * Solstice as -D directions (+X east, +Y north, as with -L). With
 * `refraction` (default), the apparent sun of a standard atmosphere; without,
 * the geometric sun, as Solstice's psa and meeus. Times at which that sun is
 * below the horizon are left out (`night`). `parsed` (parseLocalTimes) may
 * carry UTC times fixed elsewhere (saved with a project).
 * Returns { args, suns, night }: suns[i] describes the i-th -D block.
 */
export function spaPlan(
  location,
  times,
  {
    deltaUT1 = 0,
    refraction = true,
    timeZone = 'UTC',
    parsed = parseLocalTimes(times, timeZone),
    pressure,
    temperature,
    elevation,
  } = {},
) {
  const [latitude, longitude] = parseLocation(location).split(',').map(Number);
  const suns = [];
  const night = [];
  for (const { utc: time } of parsed.times) {
    const p = solarPosition({
      date: new Date(`${time}Z`),
      latitude,
      longitude,
      deltaUT1,
      pressure,
      temperature,
      elevation,
    });
    const sunElevation = refraction ? p.elevation : p.details.e0;
    if (sunElevation <= 0) {
      night.push(time);
      continue;
    }
    const d = solsticeDirection({ azimuth: p.azimuth, elevation: sunElevation });
    suns.push({
      time,
      location: { latitude, longitude },
      compass: p.azimuth,
      elevation: sunElevation,
      refraction,
      direction: `${d.azimuth.toFixed(6)},${d.elevation.toFixed(6)}`,
    });
  }
  return { args: suns.flatMap((s) => ['-D', s.direction]), suns, night };
}

// Solstice writes the -D angles of a block header with 6 significant digits.
const HEADER_PRECISION = 2e-3;
const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * Give the -D blocks of an SPA run their time and location back (labels,
 * file names), in place. `blocks` are parsed outputs ({ sun, … }), in the
 * order of the -D options; each must carry the direction its sun was given
 * (header angles), else it is left as is. Blocks after the SPA ones (-D in
 * Options) are left as is too.
 * Returns the number of SPA blocks whose direction did not match.
 */
export function annotateSpaBlocks(blocks, suns) {
  let mismatches = 0;
  blocks.forEach((block, i) => {
    const s = suns[i];
    if (!s) return;
    const [azimuth, elevation] = s.direction.split(',').map(Number);
    if (
      !(angleDiff(block.sun.azimuth, azimuth) <= HEADER_PRECISION) ||
      !(Math.abs(block.sun.elevation - elevation) <= HEADER_PRECISION)
    ) {
      mismatches += 1;
      return;
    }
    Object.assign(block.sun, {
      time: s.time,
      location: s.location,
      compass: Number(s.compass.toFixed(4)),
      algorithm: s.refraction === false ? 'spa, no refraction' : 'spa, refraction',
    });
  });
  return mismatches;
}
