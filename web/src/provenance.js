// Provenance of the app and of its results (audit 2026-12-07, AUD-03): the
// version and commit of this build, the Solstice revision and emsdk version
// it was compiled with, and, for a result, the command lines that produced
// it, their thread count and the date. Shown in the top bar, written in the
// header of CSV exports, in PNG text chunks, in a sidecar of the raw output,
// and in the project zip manifest. Pure, no DOM.
import { crc32 } from './zip.js';

/* global __BUILD_INFO__ */
/** This build (vite.config.js, build-info.mjs); unknown outside a Vite build. */
export const BUILD_INFO =
  typeof __BUILD_INFO__ !== 'undefined'
    ? __BUILD_INFO__
    : {
        app: null,
        commit: null,
        commitsSinceTag: null,
        dirty: false,
        date: null,
        solstice: { version: null, commit: null },
        emsdk: null,
      };

const short = (sha) => (sha ? sha.slice(0, 7) : null);

/**
 * Version of the app as shown: "0.2.0" for a release build, "0.2.0+11" for
 * 11 commits after it, "-dirty" for uncommitted changes, "dev" if unknown.
 */
export function appVersion(info = BUILD_INFO) {
  if (!info.app) return 'dev';
  const since = info.commitsSinceTag ? `+${info.commitsSinceTag}` : '';
  return `${info.app}${since}${info.dirty ? '-dirty' : ''}`;
}

/** "solstice-web 0.2.0+11 (b103f23) · Solstice 0.11.0": the top bar. */
export function versionLabel(info = BUILD_INFO) {
  const commit = short(info.commit);
  const app = `solstice-web ${appVersion(info)}${commit ? ` (${commit})` : ''}`;
  return `${app} · Solstice ${info.solstice?.version ?? ''}`.trim();
}

/** The build, as [key, value] pairs (top bar tooltip, export headers). */
export function buildEntries(info = BUILD_INFO) {
  return [
    ['solstice-web', appVersion(info)],
    ['solstice-web commit', `${info.commit ?? 'unknown'}${info.dirty ? ' (modified)' : ''}`],
    ['built', info.date ?? 'unknown'],
    [
      'Solstice',
      `${info.solstice?.version ?? 'unknown'} (commit ${info.solstice?.commit ?? 'unknown'})`,
    ],
    ['Emscripten (emsdk)', info.emsdk ?? 'unknown'],
  ];
}

/**
 * Provenance of a result: the build, then the run. run: { commands: [args],
 * date: Date }; the thread count is the -t of the commands (Solstice results
 * depend on it, docs/OPEN_QUESTIONS.md Q6), and each command line is given
 * as typed to Solstice, scene and receivers files included.
 */
export function provenanceEntries(run, info = BUILD_INFO) {
  const entries = buildEntries(info);
  if (!run) return entries;
  const threads = new Set();
  for (const args of run.commands ?? []) {
    const i = args.indexOf('-t');
    if (i >= 0) threads.add(args[i + 1]);
  }
  entries.push(['date', run.date ? run.date.toISOString().replace(/\.\d+Z$/, 'Z') : 'unknown']);
  if (threads.size) entries.push(['threads', [...threads].join(', ')]);
  for (const args of run.commands ?? []) entries.push(['command', `solstice ${args.join(' ')}`]);
  return entries;
}

/** Text lines "key: value", each prefixed (e.g. "# " for a CSV header). */
export function provenanceLines(entries, prefix = '') {
  return entries.map(([key, value]) => `${prefix}${key}: ${String(value).replace(/\s+/g, ' ')}`);
}

/** A CSV text with the provenance as leading "# " comment lines. */
export function withCsvHeader(csv, entries) {
  return `${provenanceLines(entries, '# ').join('\n')}\n${csv}`;
}

/** The fields of the project zip manifest: the build that saved it. */
export function manifestProvenance(info = BUILD_INFO) {
  return {
    app: appVersion(info),
    commit: info.commit,
    solstice: info.solstice?.version ?? null,
    solsticeCommit: info.solstice?.commit ?? null,
    emsdk: info.emsdk,
  };
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/**
 * PNG bytes with tEXt chunks added after the header (IHDR): `entries` as
 * [keyword, text] (Latin-1, keyword 1–79 characters; other characters are
 * replaced by "?"). Image viewers and exiftool show them; the pixels are
 * unchanged. Throws on bytes that are not a PNG.
 */
export function pngWithText(png, entries) {
  if (png.length < 33 || PNG_SIGNATURE.some((b, i) => png[i] !== b)) {
    throw new Error('not a PNG file');
  }
  const latin1 = (text) =>
    Uint8Array.from(text, (c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63));
  const chunks = entries.map(([keyword, text]) => {
    const data = new Uint8Array([...latin1(keyword.slice(0, 79)), 0, ...latin1(text)]);
    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length);
    chunk.set([116, 69, 88, 116], 4); // "tEXt"
    chunk.set(data, 8);
    view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
    return chunk;
  });
  const ihdrEnd = 8 + 12 + new DataView(png.buffer, png.byteOffset).getUint32(8);
  const size = png.length + chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(size);
  out.set(png.subarray(0, ihdrEnd));
  let at = ihdrEnd;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  out.set(png.subarray(ihdrEnd), at);
  return out;
}

/** PNG text chunks of a result: Software, Source (Solstice), Comment (the rest). */
export function pngProvenance(entries, info = BUILD_INFO) {
  return [
    ['Software', versionLabel(info)],
    ['Comment', provenanceLines(entries).join('\n')],
  ];
}
