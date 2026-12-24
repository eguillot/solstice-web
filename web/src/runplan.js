// Command lines of every Solstice invocation the app makes (AUD-04): the
// geometry preview, the Monte Carlo simulation, the radiative paths and the
// rendering, built from the values of the inputs. The app talks to Solstice
// only through these arguments and the files they name (rule 4, ADR 0004).
// Pure, no DOM: main.js reads the inputs and runs the invocations.
import { firstSunArgs, sunOptionsIn } from './sunargs.js';

/** Output files the app asks Solstice for (-o), and reads back. */
export const OUTPUTS = Object.freeze({
  geometry: 'geometry.obj',
  simulation: 'simulation.txt',
  paths: 'paths.vtk',
  render: 'render.ppm',
});

/** Realisations when the input is empty. */
export const DEFAULT_REALISATIONS = 10000;

// Thousands separator shown in counts: a narrow no-break space (SI).
const GROUP = '\u202f';

/**
 * A count typed with or without thousands separators (spaces of any kind,
 * apostrophes, underscores): "1 000 000", "1'000'000", "1000000". NaN when
 * it is not a whole number, null when it is empty.
 */
export function parseCount(text) {
  const digits = String(text ?? '').replace(/[\s\u00a0\u2009\u202f'’_]/g, '');
  if (!digits) return null;
  return /^\d+$/.test(digits) && Number.isSafeInteger(Number(digits)) ? Number(digits) : NaN;
}

/** A count with thousands separators: 1000000 → "1 000 000" (narrow spaces). */
export function formatCount(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, GROUP);
}

/**
 * Most realisations the web build takes: Solstice reads -n into an
 * `unsigned long` (cstr_to_ulong), 32 bits in wasm32, and refuses more.
 */
export const MAX_REALISATIONS = 2 ** 32 - 1;

/**
 * Realisations of the input, checked: the default when empty, refused
 * (thrown) when not a whole number of at least 1, or above
 * MAX_REALISATIONS (before any work starts, rather than Solstice's error).
 */
export function checkedRealisations(text) {
  const n = parseCount(text);
  if (n === null) return DEFAULT_REALISATIONS;
  if (!(n >= 1)) {
    throw new Error(
      `Realisations: "${String(text).trim()}" is not a whole number of at least 1 (e.g. 1 000 000).`,
    );
  }
  if (n > MAX_REALISATIONS) {
    throw new Error(
      `Realisations: ${formatCount(n)} is more than the web build of Solstice takes ` +
        `(${formatCount(MAX_REALISATIONS)}, its 32-bit limit); split it into several runs instead.`,
    );
  }
  return n;
}

/** Split the Options text into arguments, shell-like: "…" and '…' quote. */
export function splitOptions(text) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(text ?? ''))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

/**
 * The Options arguments of a simulation or rendering. Refused (thrown):
 * -o, as the app names the output files it reads back; sun options (-D, -L,
 * -T, -A), as the Sun selector owns the sun positions, which the app splits
 * into invocations.
 */
export function checkedOptions(text) {
  const extra = splitOptions(text);
  const o = extra.find((a) => /^-o/.test(a));
  if (o) {
    throw new Error(
      `Options: remove ${o}; the app chooses the output files. Use the result downloads instead.`,
    );
  }
  const sunFlags = sunOptionsIn(extra);
  if (sunFlags.length) {
    throw new Error(
      `Options: remove ${sunFlags.join(', ')}; set the sun positions with the Sun selector.`,
    );
  }
  return extra;
}

/**
 * Whether the sun positions must run in one invocation: with -G, Solstice
 * carries the random state from one position to the next.
 */
export const isJoint = (extra) => extra.some((a) => /^-G/.test(a));

/** -t from the Threads input: 1 at least. */
export const threadArgs = (value) => ['-t', String(Math.max(1, Number(value) || 1))];

const receiverArgs = (receivers) => (receivers ? ['-R', receivers] : []);

/**
 * The geometry of the first sun position as OBJ, one group per object: the
 * 3D view. `sun`: the sun arguments of every position (the first is used).
 * `extra`: the Options, given by *Simulate*, whose geometry must match the
 * simulated one; the geometry preview (example load, project restore) runs
 * without them, so that invalid Options do not prevent showing the plant.
 */
export function geometryArgs({ sun, extra = [], scene }) {
  return [
    ...firstSunArgs(sun),
    ...extra,
    '-g',
    'format=obj:split=object',
    '-o',
    OUTPUTS.geometry,
    '-f',
    scene,
  ];
}

/** The Monte Carlo simulation of the sun positions in `sun` (one group of them). */
export function simulationArgs({ threads, realisations, sun, receivers, extra = [], scene }) {
  return [
    ...threadArgs(threads),
    '-n',
    String(checkedRealisations(realisations)),
    ...sun,
    ...receiverArgs(receivers),
    ...extra,
    '-o',
    OUTPUTS.simulation,
    '-f',
    scene,
  ];
}

/** Number of radiative paths to draw: 0 (none) when empty or invalid. */
export const pathCount = (value) => Math.max(0, Number(value) || 0);

/** `paths` radiative paths of the first sun position, as VTK. */
export function pathsArgs({ threads, paths, sun, receivers, extra = [], scene }) {
  return [
    ...threadArgs(threads),
    '-n',
    String(paths),
    ...firstSunArgs(sun),
    ...receiverArgs(receivers),
    ...extra,
    '-p',
    'default',
    '-o',
    OUTPUTS.paths,
    '-f',
    scene,
  ];
}

/**
 * The -r value of a rendering: `img=WxH:spp=…:rmode=…[:camera]`. Throws on
 * an image size that is not "<width>x<height>".
 */
export function renderOptions({ size, spp, mode, camera }) {
  const img = String(size ?? '').trim();
  if (!/^\d+x\d+$/.test(img)) throw new Error('Invalid image size (e.g. 800x600).');
  const opts = [`img=${img}`, `spp=${Math.max(1, Number(spp) || 1)}`, `rmode=${mode}`];
  const cam = String(camera ?? '').trim();
  if (cam) opts.push(cam);
  return opts.join(':');
}

/** The rendering of the sun positions in `sun` (one group of them), as PPM. */
export function renderArgs({ threads, sun, extra = [], render, scene }) {
  return [
    ...threadArgs(threads),
    ...sun,
    ...extra,
    '-r',
    render,
    '-o',
    OUTPUTS.render,
    '-f',
    scene,
  ];
}

/**
 * The run options a result depends on, from the values of the form (by id),
 * to tell whether they changed since. Left out: the inputs of the other way
 * of positioning the sun, the paths (3D view only) and the checksums, and,
 * for a rendering, the realisations.
 */
export function resultOptions(values, { rendering = false } = {}) {
  const sun =
    values['sun-mode'] === 'time'
      ? ['sun-location', 'sun-times', 'sun-algo', 'sun-tz', 'sun-dut1', 'sun-refraction']
      : ['sun'];
  const keys = ['sun-mode', ...sun, 'extra', 'threads', ...(rendering ? [] : ['realisations'])];
  return JSON.stringify(keys.map((k) => [k, String(values[k] ?? '').trim()]));
}
