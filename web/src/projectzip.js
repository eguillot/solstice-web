// A whole project as a zip file: the project files at their relative paths,
// plus a manifest, solstice-web-project.json, holding the scene and receivers
// roles, the active file and the run options (as in share links, ADR 0007).
// Any zip of Solstice files opens too: without a manifest, the roles are
// guessed. Pure, no DOM.
import { MANIFEST, firstFolderClash, isSafePath } from './paths.js';
import { createZip, readZip } from './zip.js';

export { MANIFEST };
/** Version of the manifest's fields; independent of the share link format. */
export const MANIFEST_VERSION = 1;

/** Zip bytes of a project ({ files, scene, receivers, active }) and its run options. */
export async function projectToZip(project, options = {}, { date, savedWith } = {}) {
  if (Object.hasOwn(project.files, MANIFEST)) {
    throw new Error(`a project file is named ${MANIFEST}, which the zip needs for itself`);
  }
  const manifest = {
    v: MANIFEST_VERSION,
    scene: project.scene,
    receivers: project.receivers,
    active: project.active,
    options,
  };
  // The build that saved it (provenance.js); ignored when opening.
  if (savedWith) manifest.savedWith = savedWith;
  const entries = Object.keys(project.files)
    .sort()
    .map((name) => ({ name, bytes: project.files[name] }));
  entries.push({
    name: MANIFEST,
    bytes: new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`),
  });
  return createZip(entries, date ? { date } : {});
}

// Files added by archivers, not part of a project.
const JUNK = /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/;

/**
 * Project of a zip file: { files, scene, receivers, active, options,
 * manifest } (manifest: whether the zip had one; without it the roles are
 * guessed: a YAML file named like *receiver* is the receivers file, another
 * one the scene). A single top folder (a zipped project folder) is removed.
 */
export async function projectFromZip(bytes) {
  const entries = (await readZip(bytes)).filter((e) => !JUNK.test(e.name));
  // Checked before anything else: a "../" entry must not pass for a top folder.
  for (const { name } of entries) {
    if (!isSafePath(name)) throw new Error(`invalid file path ${JSON.stringify(name)} in the zip`);
  }
  // The project root: where the manifest is, else a top folder shared by
  // every file, else the root of the zip.
  const manifestEntry = entries
    .filter((e) => e.name === MANIFEST || e.name.endsWith(`/${MANIFEST}`))
    .sort((a, b) => a.name.length - b.name.length)[0];
  let root = '';
  if (manifestEntry) {
    root = manifestEntry.name.slice(0, -MANIFEST.length);
  } else {
    const tops = new Set(entries.map((e) => (e.name.includes('/') ? e.name.split('/')[0] : '')));
    if (tops.size === 1 && !tops.has('')) root = `${[...tops][0]}/`;
  }
  const files = Object.create(null);
  for (const { name, bytes: content } of entries) {
    if (!name.startsWith(root) || name === manifestEntry?.name) continue;
    files[name.slice(root.length)] = content;
  }
  if (!Object.keys(files).length) throw new Error('no project files in the zip');
  // A file and a folder of the same name: the worker's file system (and any
  // unzip tool) cannot hold both.
  const clash = firstFolderClash(Object.keys(files));
  if (clash)
    throw new Error(`invalid zip: ${clash[0]} and ${clash[1]} cannot be both a file and a folder`);

  const known = (name) => (typeof name === 'string' && Object.hasOwn(files, name) ? name : '');
  if (manifestEntry) {
    let manifest;
    try {
      manifest = JSON.parse(new TextDecoder().decode(manifestEntry.bytes));
    } catch {
      throw new Error(`invalid ${MANIFEST}`);
    }
    if (manifest?.v !== MANIFEST_VERSION) {
      throw new Error(`unsupported ${MANIFEST} version ${manifest?.v}`);
    }
    return {
      files,
      scene: known(manifest.scene),
      receivers: known(manifest.receivers),
      active: known(manifest.active) || known(manifest.scene),
      options:
        manifest.options && typeof manifest.options === 'object' ? { ...manifest.options } : {},
      manifest: true,
    };
  }
  const yamls = Object.keys(files)
    .filter((n) => /\.ya?ml$/i.test(n))
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  const receivers = yamls.find((n) => /receiver/i.test(n.split('/').pop())) ?? '';
  const scene = yamls.find((n) => n !== receivers) ?? '';
  return { files, scene, receivers, active: scene, options: {}, manifest: false };
}
