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
 * Check the name typed for a new file: `{ path, warning? }` (trimmed) when it
 * can be added to `files`, else `{ error }`. Refused: an unsafe path, an
 * existing name (creating it would empty that file), the zip manifest's name,
 * and a file/folder clash. A name that differs from an existing one only by
 * case is accepted with a warning: it clashes only when a zip is extracted
 * on a case-insensitive file system (Windows, macOS).
 */
export function newFilePath(name, files) {
  const path = String(name ?? '').trim();
  if (!path) return { error: 'empty file name' };
  if (!isSafePath(path)) {
    return { error: `invalid file path "${path}": use a relative path with "/" separators` };
  }
  if (Object.hasOwn(files, path)) return { error: `${path} already exists` };
  if (path === MANIFEST) {
    return { error: `${MANIFEST} is the name a project zip needs for itself` };
  }
  const paths = Object.keys(files);
  const clash = folderClash(path, paths);
  if (clash) return { error: `${path} and ${clash} cannot be both a file and a folder` };
  const lower = path.toLowerCase();
  const sameCase = paths.find((p) => p.toLowerCase() === lower);
  if (sameCase) {
    return {
      path,
      warning: `${path} differs from ${sameCase} only by case: they clash when the project zip is extracted on Windows or macOS`,
    };
  }
  return { path };
}
