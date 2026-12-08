// Project file paths (AUD-13). Pure, no DOM.

/** The manifest of a project zip (ADR 0010): no project file may take its name. */
export const MANIFEST = 'solstice-web-project.json';

/**
 * A project file path: relative, "/" separators, no empty, "." or ".."
 * component, so that two different paths never name the same file. Share
 * links, zips and the new file prompt all check it.
 */
export function isSafePath(path) {
  return (
    typeof path === 'string' &&
    !path.includes('\\') &&
    path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  );
}

/**
 * The existing path that `path` cannot live next to, or null: a file and a
 * folder of the same name (`a` and `a/b.yaml`) clash in the worker's file
 * system and when a zip is extracted.
 */
export function folderClash(path, paths) {
  for (const other of paths) {
    if (other.startsWith(`${path}/`) || path.startsWith(`${other}/`)) return other;
  }
  return null;
}

/**
 * A file and a folder of the same name in a whole set of paths (a zip, a
 * share link): `[file, pathUnderIt]`, or null. Linear in the number of paths.
 */
export function firstFolderClash(paths) {
  const under = new Map(); // folder -> a path under it
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      const folder = parts.slice(0, i).join('/');
      if (!under.has(folder)) under.set(folder, path);
    }
  }
  for (const path of paths) if (under.has(path)) return [path, under.get(path)];
  return null;
}

/**
 * The rules for a path entering the project next to `files` (a new file, an
 * imported one; a file of the same name is replaced): `{}` when accepted,
 * `{ warning }` when accepted with one, `{ error }` when refused. Refused: an
 * unsafe path, the zip manifest's name, and a file/folder clash. A name that
 * differs from another one only by case gets a warning: it clashes only when
 * a zip is extracted on a case-insensitive file system (Windows, macOS).
 */
export function checkPath(path, files) {
  if (!isSafePath(path)) {
    return { error: `invalid file path "${path}": use a relative path with "/" separators` };
  }
  if (path === MANIFEST) {
    return { error: `${MANIFEST} is the name a project zip needs for itself` };
  }
  const others = Object.keys(files).filter((p) => p !== path);
  const clash = folderClash(path, others);
  if (clash) return { error: `${path} and ${clash} cannot be both a file and a folder` };
  const lower = path.toLowerCase();
  const sameCase = others.find((p) => p.toLowerCase() === lower);
  if (sameCase) {
    return {
      warning: `${path} differs from ${sameCase} only by case: they clash when the project zip is extracted on Windows or macOS`,
    };
  }
  return {};
}

/**
 * Check the name typed for a new file: `{ path, warning? }` (trimmed) when it
 * can be added to `files`, else `{ error }`. Refused: an empty or existing
 * name (creating it would empty that file), and what checkPath refuses.
 */
export function newFilePath(name, files) {
  const path = String(name ?? '').trim();
  if (!path) return { error: 'empty file name' };
  if (isSafePath(path) && Object.hasOwn(files, path)) return { error: `${path} already exists` };
  const { error, warning } = checkPath(path, files);
  if (error) return { error };
  return warning ? { path, warning } : { path };
}
