// The project being edited (AUD-04): its files, the scene and receivers
// roles, the active file, and the last-modified time of every imported file.
// Every change goes through these functions, which keep the roles and the
// dates consistent with the files; main.js shows the project and saves it
// (storage.js). Pure, no DOM.
import { checkPath, newFilePath } from './paths.js';

/**
 * An empty project. `files`: path -> Uint8Array, and `modified`: path ->
 * last-modified time (ms) of a file imported from disk, none for a file
 * created or edited in the app (input checksums, provenance.js). Both have no
 * prototype: any file name is safe.
 */
export function emptyProject() {
  return {
    files: Object.create(null),
    scene: '',
    receivers: '',
    active: '',
    modified: Object.create(null),
  };
}

// The same array first: a file not edited since is not read (compared at every
// keystroke, main.js markResults).
const sameBytes = (a, b) =>
  a === b || (a.length === b.length && a.every((byte, i) => byte === b[i]));

/**
 * Whether a project holds exactly these files, scene and receivers (example,
 * empty project): nothing in it is lost if it is replaced.
 */
export function holdsOnly(project, { files, scene, receivers }) {
  const names = Object.keys(project.files);
  return (
    project.scene === scene &&
    project.receivers === receivers &&
    names.length === Object.keys(files).length &&
    names.every((name) => Object.hasOwn(files, name) && sameBytes(project.files[name], files[name]))
  );
}

/** Whether a file name is one of a YAML file. */
export const isYamlName = (name) => /\.ya?ml$/i.test(name);

/** The files the scene and receivers selectors offer, sorted. */
export const yamlFiles = (project) => Object.keys(project.files).sort().filter(isYamlName);

/**
 * Replace the whole project (example, new project, share link, zip, saved
 * project). `active` defaults to the scene ('' keeps no file open); dates
 * are kept only for files of the project.
 */
export function replaceProject(project, { files, scene = '', receivers = '', active, modified }) {
  project.files = Object.assign(Object.create(null), files);
  project.modified = Object.create(null);
  for (const [path, time] of Object.entries(modified ?? {})) {
    if (Object.hasOwn(project.files, path)) project.modified[path] = time;
  }
  project.scene = scene ?? '';
  project.receivers = receivers ?? '';
  project.active = active ?? project.scene;
}

/**
 * Add files imported from disk: [{ name, bytes, lastModified }]. A file of
 * the same name is replaced. The first YAML file becomes the scene when there
 * is none, and the last file imported is opened. The rules of new files
 * apply (checkPath): `refused` and `warnings` list the names concerned
 * ([{ name, reason }]): an unsafe path, the zip manifest's name or a
 * file/folder clash is refused; a name that differs from another only by
 * case is imported with a warning.
 */
export function importFiles(project, files) {
  const refused = [];
  const warnings = [];
  for (const { name, bytes, lastModified } of files) {
    const { error, warning } = checkPath(name, project.files);
    if (error) {
      refused.push({ name, reason: error });
      continue;
    }
    if (warning) warnings.push({ name, reason: warning });
    project.files[name] = bytes;
    if (Number.isFinite(lastModified)) project.modified[name] = lastModified;
    else delete project.modified[name];
    if (!project.scene && isYamlName(name)) project.scene = name;
    project.active = name;
  }
  return { refused, warnings };
}

/**
 * Create an empty file from the name typed for it (newFilePath: trimmed,
 * checked): `{ path, warning? }` once created and opened, else `{ error }`
 * and the project unchanged.
 */
export function createFile(project, name) {
  const checked = newFilePath(name, project.files);
  if (checked.error) return checked;
  project.files[checked.path] = new Uint8Array(0);
  delete project.modified[checked.path];
  project.active = checked.path;
  return checked;
}

/**
 * Remove a file: the roles it held are cleared, and if it was open, the
 * scene opens instead (nothing when it was the scene).
 */
export function removeFile(project, name) {
  delete project.files[name];
  delete project.modified[name];
  if (project.active === name) project.active = project.scene !== name ? project.scene : '';
  if (project.scene === name) project.scene = '';
  if (project.receivers === name) project.receivers = '';
}

/**
 * New content of a file of the project, edited in the app: its date is no
 * longer known. False, and nothing changed, when there is no such file.
 */
export function editFile(project, name, bytes) {
  if (!name || !Object.hasOwn(project.files, name)) return false;
  project.files[name] = bytes;
  delete project.modified[name];
  return true;
}

/** Whether bytes look like text (no control characters in the first 4 kB). */
export function isText(bytes) {
  const n = Math.min(bytes.length, 4096);
  for (let i = 0; i < n; i += 1) {
    const c = bytes[i];
    if (c === 0 || c < 9 || (c > 13 && c < 32)) return false;
  }
  return true;
}

const BOM = [0xef, 0xbb, 0xbf];
const hasBom = (bytes) => BOM.every((byte, i) => bytes[i] === byte);

/**
 * How a text file is encoded: 'utf-8', 'utf-16' (from its byte order mark) or
 * 'other' (Latin-1, Windows-1252…). The editors read UTF-8 only: the rest is
 * shown as replacement characters, which an edit would write.
 */
export function encodingOf(bytes) {
  const [a, b] = bytes;
  if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) return 'utf-16';
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return 'utf-8';
  } catch {
    return 'other';
  }
}

/** Warning to show with a text file that is not UTF-8; '' for one that is. */
export function encodingWarning(name, bytes) {
  const encoding = encodingOf(bytes);
  if (encoding === 'utf-8') return '';
  const fix = 'Save it as UTF-8 in your usual text editor, then import it again.';
  if (encoding === 'utf-16') {
    return `${name} is in UTF-16, which cannot be shown here: an edit would destroy it. ${fix}`;
  }
  const refused = isYamlName(name) ? ' Solstice refuses to read it.' : '';
  return `${name} is not in UTF-8: an edit here loses the characters shown as \uFFFD.${refused} ${fix}`;
}

/** Bytes of an edited text, with the byte order mark of the file it replaces. */
export function textBytes(text, previous = []) {
  const bytes = new TextEncoder().encode(text);
  if (!hasBom(previous) || hasBom(bytes)) return bytes;
  const marked = new Uint8Array(BOM.length + bytes.length);
  marked.set(BOM);
  marked.set(bytes, BOM.length);
  return marked;
}

/** Whether a file name is one of the text formats Solstice projects use. */
export const isTextName = (name) => /\.(ya?ml|txt|csv|dat|obj)$/i.test(name);
