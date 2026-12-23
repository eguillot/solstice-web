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

/** Whether a file name is one of the text formats Solstice projects use. */
export const isTextName = (name) => /\.(ya?ml|txt|csv|dat|obj)$/i.test(name);
