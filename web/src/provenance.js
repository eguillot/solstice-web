// Provenance of the app and of its results (audit 2026-12-07, AUD-03): the
// version and commit of this build, the Solstice revision and emsdk version
// it was compiled with, and, for a result, the command lines that produced
// it, their thread count, the date and, optionally, a SHA-256 of every input
// file. Shown in the top bar, written in the header of CSV exports, in PNG
// text chunks, in a sidecar of the raw output, and in the project zip
// manifest. Text is UTF-8 everywhere (PNG iTXt chunks, not Latin-1 tEXt).
// Pure, no DOM (Web Crypto for the checksums).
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
        gui: null,
      };

const short = (sha) => (sha ? sha.slice(0, 7) : null);

/**
 * Version of the app as shown: "0.2.0" for a release build, "0.2.0+11" for
 * 11 commits after it, "0.2.0+?" when its tag was not found (shallow clone,
 * fork without tags: maybe not the release), "-dirty" for uncommitted
 * changes, "dev" if unknown.
 */
export function appVersion(info = BUILD_INFO) {
  if (!info.app) return 'dev';
  const n = info.commitsSinceTag;
  const since = n === null || n === undefined ? '+?' : n > 0 ? `+${n}` : '';
  return `${info.app}${since}${info.dirty ? '-dirty' : ''}`;
}

/** "solstice-web 0.2.0+11 (b103f23) · Solstice 0.11.0": the top bar. */
export function versionLabel(info = BUILD_INFO) {
  const commit = short(info.commit);
  const app = `solstice-web ${appVersion(info)}${commit ? ` (${commit})` : ''}`;
  return `${app} · Solstice ${info.solstice?.version ?? ''}`.trim();
}

/**
 * The build and what runs it, as [key, value] pairs, for the About window:
 * `cores` and `browser` (its user agent) serve bug reports, not results.
 */
export function aboutEntries({ cores, browser }, info = BUILD_INFO) {
  return [
    ...buildEntries(info),
    ['solstice-gui (scene editor)', info.gui ?? 'unknown'],
    ['threads', cores],
    ['browser', browser],
  ];
}

/** The build, as [key, value] pairs (About window, export headers). */
export function buildEntries(info = BUILD_INFO) {
  return [
    ['solstice-web', appVersion(info)],
    ['solstice-web commit', `${info.commit ?? 'unknown'}${info.dirty ? ' (modified)' : ''}`],
    ['commits since tag', info.commitsSinceTag ?? 'unknown'],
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
 * date: Date, inputs?: [{ path, sha256, modified }] } (inputChecksums());
 * the thread count is the -t of the commands (Solstice results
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
  entries.push(['date', run.date ? isoSeconds(run.date) : 'unknown']);
  if (threads.size) entries.push(['threads', [...threads].join(', ')]);
  for (const args of run.commands ?? []) entries.push(['command', `solstice ${args.join(' ')}`]);
  for (const { path, sha256, modified } of run.inputs ?? []) {
    const date = Number.isFinite(modified) ? isoSeconds(new Date(modified)) : 'unknown';
    entries.push(['input', `${sha256}  ${path}  modified ${date}`]);
  }
  return entries;
}

const isoSeconds = (date) => date.toISOString().replace(/\.\d+Z$/, 'Z');

/**
 * SHA-256 of every project file, by path, with its last-modified time when
 * it was imported (`modified[path]`, ms; unknown for files created or edited
 * in the app): [{ path, sha256, modified }], sorted by path.
 */
export async function inputChecksums(files, modified = {}, subtle = globalThis.crypto.subtle) {
  const paths = Object.keys(files).sort();
  return Promise.all(
    paths.map(async (path) => {
      const digest = new Uint8Array(await subtle.digest('SHA-256', files[path]));
      const sha256 = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
      return { path, sha256, modified: Object.hasOwn(modified, path) ? modified[path] : null };
    }),
  );
}

/** Text lines "key: value", each prefixed (e.g. "# " for a CSV header). */
export function provenanceLines(entries, prefix = '') {
  // One line per entry; spaces inside a value are kept ("<sha256>  <path>").
  return entries.map(
    ([key, value]) => `${prefix}${key}: ${String(value).replace(/\s*[\r\n]+\s*/g, ' ')}`,
  );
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
 * PNG bytes with iTXt chunks (UTF-8 text, uncompressed, no language) added
 * after the header (IHDR): `entries` as [keyword, text]. The keyword is
 * Latin-1, 1–79 characters, as the format requires (other characters become
 * "?"); the text is UTF-8. Image viewers and exiftool show them; the pixels
 * are unchanged. Throws on bytes that are not a PNG.
 */
export function pngWithText(png, entries) {
  if (png.length < 33 || PNG_SIGNATURE.some((b, i) => png[i] !== b)) {
    throw new Error('not a PNG file');
  }
  const latin1 = (text) =>
    Uint8Array.from(text, (c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63));
  const utf8 = new TextEncoder();
  const chunks = entries.map(([keyword, text]) => {
    // keyword \0, compression flag 0, method 0, language "" \0, translated keyword "" \0, text
    const data = new Uint8Array([
      ...latin1(keyword.slice(0, 79)),
      0,
      0,
      0,
      0,
      0,
      ...utf8.encode(text),
    ]);
    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length);
    chunk.set([105, 84, 88, 116], 4); // "iTXt"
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

/** PNG text chunks of a result: Software (the version label), Comment (every entry). */
export function pngProvenance(entries, info = BUILD_INFO) {
  return [
    ['Software', versionLabel(info)],
    ['Comment', provenanceLines(entries).join('\n')],
  ];
}
