// Local times for the Location & time sun mode: times typed in a time zone
// (UTC, a fixed offset or an IANA zone such as Europe/Paris) converted to the
// UTC times Solstice and the SPA use, and solar noon. Pure, no DOM: time zone
// rules come from the JavaScript engine (Intl), no dependency.
import { solarPosition } from './spa.js';

const MINUTE = 60000;
const pad = (n, w = 2) => String(Math.abs(n)).padStart(w, '0');

/**
 * Time zone from text: "" or "UTC" or "Z"; a fixed offset "UTC+2", "+02:00",
 * "-0530", "UTC-3:30"; or an IANA name ("Europe/Paris"). Returns
 * { kind: 'utc' } | { kind: 'offset', minutes } | { kind: 'iana', zone }.
 */
export function parseTimeZone(text) {
  const t = text.trim();
  if (!t || /^(utc|gmt|z)$/i.test(t)) return { kind: 'utc', label: 'UTC' };
  const m = /^(?:utc|gmt)?\s*([+-])(\d{1,2})(?::?(\d{2}))?$/i.exec(t);
  if (m) {
    const minutes = (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
    if (Math.abs(minutes) > 14 * 60 || Number(m[3] ?? 0) >= 60) {
      throw new Error(`Invalid time zone offset "${t}" (from UTC-14:00 to UTC+14:00)`);
    }
    if (minutes === 0) return { kind: 'utc', label: 'UTC' };
    const sign = minutes < 0 ? '-' : '+';
    const label = `UTC${sign}${pad(Math.trunc(minutes / 60))}:${pad(minutes % 60)}`;
    return { kind: 'offset', minutes, label };
  }
  try {
    const zone = new Intl.DateTimeFormat('en-US', { timeZone: t }).resolvedOptions().timeZone;
    return zone === 'UTC' ? { kind: 'utc', label: 'UTC' } : { kind: 'iana', zone, label: zone };
  } catch {
    throw new Error(
      `Unknown time zone "${t}" (expected UTC, an offset such as UTC+2 or -05:30, or a zone such as Europe/Paris)`,
    );
  }
}

/** Offset of a time zone from UTC at an instant, in minutes (east positive). */
export function zoneOffset(tz, ms) {
  if (tz.kind === 'utc') return 0;
  if (tz.kind === 'offset') return tz.minutes;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz.zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const local = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round((local - Math.floor(ms / 1000) * 1000) / MINUTE);
}

const iso = (ms) => new Date(ms).toISOString().slice(0, 19);

/**
 * UTC time ("YYYY-MM-DDThh:mm:ss") of a local wall-clock time
 * ("YYYY-MM-DDThh:mm:ss", already validated) in a time zone. A time skipped
 * by a daylight saving change is refused; a repeated one (clocks set back)
 * is the first occurrence.
 */
export function localToUtc(local, tz) {
  const wall = Date.parse(`${local}Z`);
  if (tz.kind !== 'iana') return iso(wall - zoneOffset(tz, wall) * MINUTE);
  // Offsets in force a day around: the wall time maps to wall - offset for
  // one of them (two around a change), or to none when it was skipped.
  const candidates = [...new Set([-1440, 0, 1440].map((d) => zoneOffset(tz, wall + d * MINUTE)))]
    .map((offset) => wall - offset * MINUTE)
    .filter((utc) => utc + zoneOffset(tz, utc) * MINUTE === wall)
    .sort((a, b) => a - b);
  if (!candidates.length) {
    throw new Error(
      `${local.replace('T', ' ')} does not exist in ${tz.zone} (skipped by a daylight saving time change)`,
    );
  }
  return iso(candidates[0]);
}

/** Local wall-clock time ("YYYY-MM-DDThh:mm:ss") of a UTC time in a time zone. */
export function utcToLocal(utc, tz) {
  const ms = Date.parse(`${utc}Z`);
  return iso(ms + zoneOffset(tz, ms) * MINUTE);
}

/**
 * Solar noon (upper transit of the sun's centre across the local meridian),
 * as a UTC instant in ms, on the UTC day containing `dayMs`, at a longitude.
 * Newton iterations on the SPA's local hour angle; ±1 s.
 */
export function solarNoon(dayMs, latitude, longitude) {
  const day = Math.floor(dayMs / 86400000) * 86400000;
  let t = day + (12 - longitude / 15) * 3600000; // mean solar noon
  for (let i = 0; i < 4; i += 1) {
    const { H } = solarPosition({ date: new Date(t), latitude, longitude }).details;
    const hourAngle = ((H + 540) % 360) - 180; // degrees, (-180, 180]
    t -= (hourAngle / 360.98564736629) * 86400000;
  }
  return Math.round(t / 1000) * 1000;
}

/**
 * Local times of solar noon in a time zone, one per local date of `localTimes`
 * ("YYYY-MM-DDThh:mm:ss"), in order, without repeating a date.
 */
export function solarNoons(localTimes, tz, latitude, longitude) {
  const dates = [...new Set(localTimes.map((t) => t.slice(0, 10)))];
  return dates.map((date) => {
    // Local noon of that date as a first guess of the UTC day, then the
    // transit nearest to it.
    const guess = Date.parse(localToUtcLoose(`${date}T12:00:00`, tz));
    let noon = solarNoon(guess, latitude, longitude);
    for (const shift of [-86400000, 86400000]) {
      const other = solarNoon(guess + shift, latitude, longitude);
      if (
        utcToLocal(iso(other), tz).startsWith(date) &&
        !utcToLocal(iso(noon), tz).startsWith(date)
      ) {
        noon = other;
      }
    }
    return utcToLocal(iso(noon), tz).slice(0, 19);
  });
}

// localToUtc without refusing skipped times (noon is never skipped in
// practice; a guess is enough here).
function localToUtcLoose(local, tz) {
  try {
    return `${localToUtc(local, tz)}Z`;
  } catch {
    const wall = Date.parse(`${local}Z`);
    return `${iso(wall - zoneOffset(tz, wall) * MINUTE)}Z`;
  }
}
