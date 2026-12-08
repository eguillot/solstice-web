// Share links: a whole project (files and run options) compressed into the
// fragment of the page URL, `#project=<data>` (ADR 0007). The fragment is
// never sent to the server, so a shared project stays between the people who
// exchange the link. Pure functions, no DOM: they run in browsers and Node.js.
//
// <data> = base64url(deflate-raw(UTF-8(JSON))), the JSON being
//   { v: 1, scene, receivers, active,
//     options: { <run option id>: value, …, 'sun-times-utc' },  (RUN_OPTIONS, main.js)
//     files: { <path>: { text } | { base64 } } }

import { fromBase64, pipe, toBase64 } from './bytes.js';
import { firstFolderClash, isSafePath } from './paths.js';

export const SHARE_VERSION = 1;
export const SHARE_PREFIX = '#project=';
/** Links longer than this may be cut by mail or chat applications. */
export const SHARE_WARN_LENGTH = 32 * 1024;
/** Hard limit: Chromium refuses URLs above 2 MB. */
export const SHARE_MAX_LENGTH = 2 * 1024 * 1024 - 4096;
/** Decompressed size limit, so that a crafted link cannot exhaust the tab's memory. */
export const SHARE_MAX_DECODED = 64 * 1024 * 1024;

const utf8 = new TextDecoder('utf-8', { fatal: true });

// File maps have no prototype: a file may be named "__proto__" or
// "constructor" without touching Object.prototype or being shadowed by it.
const fileMap = () => Object.create(null);

/** Plain JSON-able description of a project; text files stay readable text. */
export function serializeProject(project, options = {}) {
  const files = fileMap();
  for (const [path, bytes] of Object.entries(project.files)) {
    let text = null;
    try {
      text = utf8.decode(bytes);
    } catch {
      /* binary */
    }
    files[path] = text !== null && !text.includes('\0') ? { text } : { base64: toBase64(bytes) };
  }
  return {
    v: SHARE_VERSION,
    scene: project.scene,
    receivers: project.receivers,
    active: project.active,
    options,
    files,
  };
}

/** Inverse of serializeProject: { files: {path: Uint8Array}, scene, receivers, active, options }. */
export function deserializeProject(data) {
  if (!data || typeof data !== 'object' || typeof data.files !== 'object') {
    throw new Error('not a solstice-web project');
  }
  if (data.v !== SHARE_VERSION) throw new Error(`unsupported share link version ${data.v}`);
  const encoder = new TextEncoder();
  const files = fileMap();
  for (const [path, file] of Object.entries(data.files)) {
    if (!isSafePath(path)) {
      throw new Error(`invalid file path ${JSON.stringify(path)}`);
    }
    if (typeof file?.text === 'string') files[path] = encoder.encode(file.text);
    else if (typeof file?.base64 === 'string') files[path] = fromBase64(file.base64);
    else throw new Error(`invalid file ${path}`);
  }
  const clash = firstFolderClash(Object.keys(files));
  if (clash) throw new Error(`${clash[0]} and ${clash[1]} cannot be both a file and a folder`);
  const known = (name) => (typeof name === 'string' && Object.hasOwn(files, name) ? name : '');
  return {
    files,
    scene: known(data.scene),
    receivers: known(data.receivers),
    active: known(data.active) || known(data.scene),
    options: typeof data.options === 'object' && data.options ? data.options : {},
  };
}

/** Compress a serialized project into the URL-safe <data> of a share link. */
export async function encodeShare(data) {
  const json = new TextEncoder().encode(JSON.stringify(data));
  const packed = await pipe(json, new CompressionStream('deflate-raw'));
  return toBase64(packed).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Inverse of encodeShare. Throws on malformed data or above `maxBytes` decompressed. */
export async function decodeShare(text, { maxBytes = SHARE_MAX_DECODED } = {}) {
  const b64 = text.replaceAll('-', '+').replaceAll('_', '/');
  const packed = fromBase64(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const json = await pipe(packed, new DecompressionStream('deflate-raw'), {
    limit: maxBytes,
    tooLarge: () => new Error(`share link expands beyond ${Math.round(maxBytes / 1048576)} MB`),
  });
  return JSON.parse(utf8.decode(json));
}

/** The <data> of a URL fragment, or null when it is not a share link. */
export function shareData(hash) {
  return hash.startsWith(SHARE_PREFIX) ? hash.slice(SHARE_PREFIX.length) : null;
}
