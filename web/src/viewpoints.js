// Viewpoints of the 3D view: named cameras kept in a file of the project,
// viewpoints.json, so that they are saved in the browser, shared and exported
// with it, and imported into another project as any file. Solstice does not
// read it. Pure, no DOM.
//   { "v": 1, "viewpoints": [
//     { "name": "Front", "position": [3, -13, 1], "target": [0, 0, 0] } ] }
// In the scene's frame and unit, Z up; `target`: a point looked at.

export const VIEWPOINTS = 'viewpoints.json';
/** Version of the file's fields. */
export const VIEWPOINTS_VERSION = 1;

const isPoint = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
const round = (point) => point.map((v) => Number(v.toPrecision(7)));

/** The viewpoints of a project's files; throws if the file is not valid. */
export function readViewpoints(files) {
  if (!Object.hasOwn(files, VIEWPOINTS)) return [];
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(files[VIEWPOINTS]));
  } catch (error) {
    throw new Error(`${VIEWPOINTS}: ${error.message}`, { cause: error });
  }
  if (data?.v !== VIEWPOINTS_VERSION) {
    throw new Error(`${VIEWPOINTS}: unsupported version ${data?.v}`);
  }
  if (!Array.isArray(data.viewpoints)) throw new Error(`${VIEWPOINTS}: no list "viewpoints"`);
  const names = new Set();
  return data.viewpoints.map((viewpoint, i) => {
    const { name, position, target } = viewpoint ?? {};
    const fail = (reason) => new Error(`${VIEWPOINTS}: viewpoint ${i + 1}: ${reason}`);
    if (typeof name !== 'string' || !name.trim()) throw fail('no name');
    if (names.has(name)) throw fail(`the name "${name}" is already used`);
    if (!isPoint(position) || !isPoint(target)) {
      throw fail('position and target must be [x, y, z]');
    }
    if (position.every((v, k) => v === target[k])) throw fail('position and target are the same');
    names.add(name);
    return { name, position, target };
  });
}

/** Bytes of the file for these viewpoints, one per line. */
export function viewpointsFile(viewpoints) {
  const lines = viewpoints.map(({ name, position, target }) => {
    const point = (p) => `[${round(p).join(', ')}]`;
    return `    { "name": ${JSON.stringify(name)}, "position": ${point(position)}, "target": ${point(target)} }`;
  });
  return new TextEncoder().encode(
    `{\n  "v": ${VIEWPOINTS_VERSION},\n  "viewpoints": [\n${lines.join(',\n')}\n  ]\n}\n`,
  );
}

/** The list with a viewpoint added, or replaced in its place if the name exists. */
export function withViewpoint(viewpoints, viewpoint) {
  const at = viewpoints.findIndex(({ name }) => name === viewpoint.name);
  return at < 0 ? [...viewpoints, viewpoint] : viewpoints.with(at, viewpoint);
}

/** A name not used yet: "View 1", "View 2"… */
export function nextName(viewpoints) {
  let n = viewpoints.length + 1;
  while (viewpoints.some(({ name }) => name === `View ${n}`)) n += 1;
  return `View ${n}`;
}

/** The files of a project that make its results: all but the viewpoints. */
export function resultFiles(files) {
  const others = Object.assign(Object.create(null), files);
  delete others[VIEWPOINTS];
  return others;
}
