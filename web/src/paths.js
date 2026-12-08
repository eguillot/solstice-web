// Project file paths (AUD-13). Pure, no DOM.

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
 * Check the name typed for a new file: `{ path }` (trimmed) when it can be
 * added to `files`, else `{ error }`. An existing name is refused, as
 * creating it would empty that file.
 */
export function newFilePath(name, files) {
  const path = String(name ?? '').trim();
  if (!path) return { error: 'empty file name' };
  if (!isSafePath(path)) {
    return { error: `invalid file path "${path}": use a relative path with "/" separators` };
  }
  if (Object.hasOwn(files, path)) return { error: `${path} already exists` };
  return { path };
}
