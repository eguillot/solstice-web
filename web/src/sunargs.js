// Command line arguments positioning the sun (-D, or -A -L -T), built from
// the run panel inputs and validated before Solstice sees them. Pure
// functions, no DOM. See docs/sun-position.md.

const splitList = (text) => text.split(/[;\s]+/).filter(Boolean);

/** "az,el;az,el" -> ['-D', 'az,el', …]. Throws on a malformed direction. */
export function directionArgs(text) {
  const dirs = splitList(text);
  for (const d of dirs) {
    if (!/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(d)) {
      throw new Error(`Invalid sun direction "${d}" (expected azimuth,elevation)`);
    }
  }
  if (!dirs.length) throw new Error('No sun direction given.');
  return dirs.flatMap((d) => ['-D', d]);
}

/** "lat,lon" in degrees, north and east positive. Throws when out of range. */
export function parseLocation(text) {
  const location = text.replace(/\s+/g, '');
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(location);
  if (!m || Math.abs(Number(m[1])) > 90 || Math.abs(Number(m[2])) > 180) {
    throw new Error(
      `Invalid location "${text.trim()}" (expected latitude,longitude in degrees, e.g. 43.605,1.445)`,
    );
  }
  return location;
}

/**
 * UTC times "YYYY-MM-DDThh:mm[:ss]" separated by spaces or ";", returned as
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
      throw new Error(`Invalid time "${t}" (expected UTC YYYY-MM-DDThh:mm[:ss])`);
    }
    return full;
  });
  if (!times.length) throw new Error('No time given (Times, UTC).');
  return times;
}

/** ['-A', algo, '-L', location, '-T', t1, '-T', t2, …]. */
export function locationTimeArgs(location, times, algorithm) {
  if (!['psa', 'meeus'].includes(algorithm)) throw new Error(`Unknown algorithm "${algorithm}"`);
  const args = ['-A', algorithm, '-L', parseLocation(location)];
  for (const t of parseUtcTimes(times)) args.push('-T', t);
  return args;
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
