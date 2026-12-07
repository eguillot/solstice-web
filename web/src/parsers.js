// Parsers for the outputs of Solstice, see the solstice-output(5) man page.
// Pure functions without DOM dependencies (unit tested with node --test).

export const GLOBAL_KEYS = [
  'potentialFlux',
  'absorbedFlux',
  'cosFactor',
  'shadowLoss',
  'missingLoss',
  'materialsLoss',
  'atmosphericLoss',
];

export const SIDE_KEYS = [
  'incomingFlux',
  'inIfNoMatLoss',
  'inIfNoAtmLoss',
  'inMatLoss',
  'inAtmLoss',
  'absorbedFlux',
  'absIfNoMatLoss',
  'absIfNoAtmLoss',
  'absMatLoss',
  'absAtmLoss',
  'efficiency',
];

const NUM = '(\\S+)';
const VECTOR = `\\(${NUM} ${NUM} ${NUM}\\)`;
// -D azimuth,elevation
const SUN_DIRECTION_RE = new RegExp(`^#--- Sun direction: ${NUM} ${NUM} ${VECTOR}`);
// -L latitude,longitude -T time (sun position computed by Solstice, -A algorithm)
const SUN_TIME_RE = new RegExp(`^#--- Sun location and time: ${NUM} ${NUM} ${NUM} ${VECTOR}`);

const DEG = 180 / Math.PI;
const round = (x, digits = 4) => Number(x.toFixed(digits));

/**
 * Sun position from a propagation vector (from the sun towards the scene):
 * azimuth and elevation in the convention of -D (azimuth 0° = +X,
 * counter-clockwise), and the compass azimuth (from +Y, clockwise), which is
 * the azimuth from north when +X is east and +Y north, as with -L.
 */
export function sunAngles(vector) {
  const [x, y, z] = vector.map((v) => -v); // towards the sun
  const norm = Math.hypot(x, y, z) || 1;
  const elevation = Math.asin(Math.max(-1, Math.min(1, z / norm))) * DEG;
  const azimuth = (Math.atan2(y, x) * DEG + 360) % 360;
  const compass = (Math.atan2(x, y) * DEG + 360) % 360;
  return { azimuth: round(azimuth), elevation: round(elevation), compass: round(compass) };
}

function parseSunHeader(line) {
  let m = SUN_DIRECTION_RE.exec(line);
  if (m) {
    const vector = [Number(m[3]), Number(m[4]), Number(m[5])];
    return { azimuth: Number(m[1]), elevation: Number(m[2]), vector };
  }
  m = SUN_TIME_RE.exec(line);
  if (m) {
    const vector = [Number(m[4]), Number(m[5]), Number(m[6])];
    const { azimuth, elevation, compass } = sunAngles(vector);
    return {
      azimuth,
      elevation,
      compass,
      vector,
      location: { latitude: Number(m[1]), longitude: Number(m[2]) },
      time: m[3],
    };
  }
  return null;
}

/** Short human readable name of a sun block. */
export function sunLabel(sun) {
  if (sun.time) {
    const angles = `elevation ${sun.elevation.toFixed(2)}°, azimuth ${sun.compass.toFixed(2)}° from north`;
    if (sun.local) {
      // Typed in a time zone (sunargs annotateLocalTimes): local first.
      return `${sun.local.time.replace('T', ' ')} ${sun.local.zone} (${sun.time.slice(11)} UTC, ${angles})`;
    }
    return `${sun.time.replace('T', ' ')} UTC (${angles})`;
  }
  return `${sun.azimuth}°, ${sun.elevation}°`;
}

/** File name friendly identifier of a sun block. */
export function sunSlug(sun) {
  return sun.time ? sun.time.replaceAll(':', '-') : `${sun.azimuth}-${sun.elevation}`;
}

/**
 * Split an output into one chunk per sun direction: one per -D option, or
 * one per -T option (with -L), in the order of the command line.
 */
export function splitBySun(text) {
  const blocks = [];
  let current = null;
  for (const line of text.split('\n')) {
    const sun = parseSunHeader(line);
    if (sun) {
      current = { sun, lines: [] };
      blocks.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  return blocks;
}

const estimate = (values, i) => ({ E: values[i], SE: values[i + 1] });

function readSide(values, offset) {
  const side = {};
  SIDE_KEYS.forEach((key, k) => {
    side[key] = estimate(values, offset + 2 * k);
  });
  // Both sides are always written; -1 marks a non receiving side.
  side.valid = side.incomingFlux.E !== -1;
  return side;
}

function numbers(tokens) {
  return tokens.map(Number);
}

/** Parse the output of a simulation (possibly several sun directions). */
export function parseSimulation(text) {
  return splitBySun(text).map(({ sun, lines }) => parseSimulationBlock(sun, lines));
}

function parseSimulationBlock(sun, lines) {
  let i = 0;
  const next = () => {
    while (i < lines.length && lines[i].trim() === '') i += 1;
    return i < lines.length ? lines[i++] : null;
  };

  const header = next().trim().split(/\s+/).map(Number);
  const [nGlobal, nReceivers, nPrimaries, realisations, failed] = header;
  const result = {
    sun,
    counts: { global: nGlobal, receivers: nReceivers, primaries: nPrimaries, realisations, failed },
    global: {},
    receivers: [],
    primaries: [],
    receiverXprimary: [],
    maps: [],
  };

  for (let g = 0; g < nGlobal; g += 1) {
    const [E, SE] = next().trim().split(/\s+/).map(Number);
    result.global[GLOBAL_KEYS[g] ?? `global${g}`] = { E, SE };
  }

  for (let r = 0; r < nReceivers; r += 1) {
    const tokens = next().trim().split(/\s+/);
    const values = numbers(tokens.slice(3));
    result.receivers.push({
      name: tokens[0],
      id: Number(tokens[1]),
      area: Number(tokens[2]),
      front: readSide(values, 0),
      back: readSide(values, 2 * SIDE_KEYS.length),
    });
  }

  for (let p = 0; p < nPrimaries; p += 1) {
    const tokens = next().trim().split(/\s+/);
    const values = numbers(tokens.slice(4));
    result.primaries.push({
      name: tokens[0],
      id: Number(tokens[1]),
      area: Number(tokens[2]),
      samples: Number(tokens[3]),
      cosFactor: estimate(values, 0),
      shadowLoss: estimate(values, 2),
    });
  }

  const rxpKeys = SIDE_KEYS.filter((k) => k !== 'efficiency');
  for (let k = 0; k < nReceivers * nPrimaries; k += 1) {
    const tokens = next().trim().split(/\s+/);
    const values = numbers(tokens.slice(2));
    const side = (offset) => {
      const s = {};
      rxpKeys.forEach((key, j) => {
        s[key] = estimate(values, offset + 2 * j);
      });
      return s;
    };
    result.receiverXprimary.push({
      receiverId: Number(tokens[0]),
      primaryId: Number(tokens[1]),
      front: side(0),
      back: side(2 * rxpKeys.length),
    });
  }

  // Receiver maps: ASCII VTK documents following the results.
  const rest = lines.slice(i).join('\n');
  result.maps = splitVtk(rest).map(parseVtkPolyData);
  return result;
}

/** Split a text holding several concatenated VTK documents. */
export function splitVtk(text) {
  const parts = text.split(/^(?=# vtk DataFile Version)/m);
  return parts.filter((p) => p.startsWith('# vtk DataFile Version'));
}

/**
 * Parse an ASCII VTK POLYDATA document: receiver maps (triangles + per cell
 * flux densities) and radiative paths (polylines + path type).
 */
export function parseVtkPolyData(text) {
  const tokens = text.split(/\s+/).filter(Boolean);
  const lines = text.split('\n');
  const out = {
    title: lines[1]?.trim() ?? '',
    points: new Float32Array(0),
    polygons: [],
    lines: [],
    cellData: [],
    lookupTables: {},
  };

  // Tokenize after the 3 header lines (version, title, ASCII).
  let headerLength = 0;
  for (let l = 0; l < 3; l += 1) headerLength += lines[l].split(/\s+/).filter(Boolean).length;
  let t = headerLength;
  const take = () => tokens[t++];

  let nCells = 0;
  while (t < tokens.length) {
    const kw = take();
    if (kw === 'DATASET') {
      take();
    } else if (kw === 'POINTS') {
      const n = Number(take());
      take(); // type
      const pts = new Float32Array(3 * n);
      for (let k = 0; k < 3 * n; k += 1) pts[k] = Number(take());
      out.points = pts;
    } else if (kw === 'POLYGONS' || kw === 'LINES') {
      const n = Number(take());
      take(); // size
      const list = kw === 'POLYGONS' ? out.polygons : out.lines;
      for (let c = 0; c < n; c += 1) {
        const m = Number(take());
        const ids = new Array(m);
        for (let k = 0; k < m; k += 1) ids[k] = Number(take());
        list.push(ids);
      }
    } else if (kw === 'CELL_DATA') {
      nCells = Number(take());
    } else if (kw === 'SCALARS') {
      const name = take();
      take(); // type
      // The number of components is optional in the VTK grammar.
      let components = 1;
      if (/^\d+$/.test(tokens[t])) components = Number(take());
      let table = 'default';
      if (tokens[t] === 'LOOKUP_TABLE') {
        take();
        table = take();
      }
      const values = new Float64Array(nCells * components);
      for (let k = 0; k < values.length; k += 1) values[k] = Number(take());
      out.cellData.push({ name, components, table, values });
    } else if (kw === 'LOOKUP_TABLE') {
      const name = take();
      const n = Number(take());
      const colors = [];
      for (let k = 0; k < n; k += 1) {
        colors.push([Number(take()), Number(take()), Number(take()), Number(take())]);
      }
      out.lookupTables[name] = colors;
    }
  }
  return out;
}

/** Parse the per sun direction radiative paths output (-p option). */
export function parsePaths(text) {
  return splitBySun(text).map(({ sun, lines }) => ({
    sun,
    paths: parseVtkPolyData(lines.join('\n')),
  }));
}

/**
 * Parse an OBJ file as written by "solstice -g format=obj". Returns one mesh
 * per group with its material name and 0-based global vertex indices.
 *
 * With the split=object and split=geometry sub-options, Solstice writes
 * several OBJ documents separated by "---" lines, and vertex indices restart
 * at 1 in each of them (see solstice_dump.c).
 */
export function parseObj(text) {
  const vertices = [];
  const groups = [];
  let group = null;
  let material = 'default';
  let base = 0; // index of the first vertex of the current OBJ document
  const ensureGroup = (name) => {
    group = { name, material, faces: [] };
    groups.push(group);
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line === '---') {
      base = vertices.length / 3;
      continue;
    }
    const [kw, ...args] = line.split(/\s+/);
    if (kw === 'v') {
      vertices.push(Number(args[0]), Number(args[1]), Number(args[2]));
    } else if (kw === 'g' || kw === 'o') {
      ensureGroup(args.join(' '));
    } else if (kw === 'usemtl') {
      material = args[0];
      if (group && group.faces.length === 0) group.material = material;
      else ensureGroup(group ? group.name : 'default');
    } else if (kw === 'f') {
      if (!group) ensureGroup('default');
      const ids = args.map((a) => {
        const n = Number(a.split('/')[0]);
        return n < 0 ? vertices.length / 3 + n : base + n - 1;
      });
      for (let k = 1; k + 1 < ids.length; k += 1) group.faces.push(ids[0], ids[k], ids[k + 1]);
    }
  }
  return { vertices: new Float32Array(vertices), groups: groups.filter((g) => g.faces.length) };
}

/** Parse the geometry dump of "solstice -g", one OBJ per sun direction. */
export function parseGeometry(text) {
  const blocks = splitBySun(text);
  if (blocks.length === 0) return [{ sun: null, mesh: parseObj(text) }];
  return blocks.map(({ sun, lines }) => ({ sun, mesh: parseObj(lines.join('\n')) }));
}

/** Parse a PPM image (P3 ASCII or P6 binary as a latin1 string). */
export function parsePpm(text) {
  let pos = 0;
  const token = () => {
    for (;;) {
      while (pos < text.length && /\s/.test(text[pos])) pos += 1;
      if (text[pos] === '#') {
        while (pos < text.length && text[pos] !== '\n') pos += 1;
      } else break;
    }
    const start = pos;
    while (pos < text.length && !/\s/.test(text[pos])) pos += 1;
    return text.slice(start, pos);
  };
  const magic = token();
  const width = Number(token());
  const height = Number(token());
  const maxval = Number(token());
  const rgba = new Uint8ClampedArray(width * height * 4);
  const scale = 255 / maxval;
  if (magic === 'P3') {
    for (let p = 0; p < width * height; p += 1) {
      rgba[4 * p] = Number(token()) * scale;
      rgba[4 * p + 1] = Number(token()) * scale;
      rgba[4 * p + 2] = Number(token()) * scale;
      rgba[4 * p + 3] = 255;
    }
  } else if (magic === 'P6') {
    pos += 1;
    for (let p = 0; p < width * height; p += 1) {
      rgba[4 * p] = text.charCodeAt(pos++) * scale;
      rgba[4 * p + 1] = text.charCodeAt(pos++) * scale;
      rgba[4 * p + 2] = text.charCodeAt(pos++) * scale;
      rgba[4 * p + 3] = 255;
    }
  } else {
    throw new Error(`Unsupported image format: ${magic}`);
  }
  return { width, height, rgba };
}

/** Parse the rendering output: one PPM image per sun direction. */
export function parseRendering(text) {
  return splitBySun(text).map(({ sun, lines }) => ({ sun, image: parsePpm(lines.join('\n')) }));
}

/**
 * Error locations in Solstice's standard error: "file:line:column: message",
 * then one "<tab>by file:line:column" line per enclosing YAML node (outermost
 * last). Lines and columns are 1-based. Other lines (e.g. "Could not open
 * the list of receivers `missing.yaml'.") have no location and are left out.
 * Returns [{ file, line, column, message, by: [{ file, line, column }] }].
 */
export function parseSolsticeErrors(text) {
  const errors = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    const by = /^\s+by (.+):(\d+):(\d+)$/.exec(line);
    if (by) {
      errors.at(-1)?.by.push({ file: by[1], line: Number(by[2]), column: Number(by[3]) });
      continue;
    }
    const m = /^(\S[^:]*):(\d+):(\d+): (.+)$/.exec(line);
    if (m) {
      errors.push({
        file: m[1],
        line: Number(m[2]),
        column: Number(m[3]),
        message: m[4],
        by: [],
      });
    }
  }
  return errors;
}
