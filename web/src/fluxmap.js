// Receiver flux maps as data: per triangle values, CSV export and
// rasterisation to an RGBA image for the PNG export. Pure functions, no DOM.
//
// A map is a parsed VTK POLYDATA (parseVtkPolyData): points, triangles
// (polygons) and cell arrays of 2 components, the estimate and its standard
// error, in W/m² (docs/solstice-outputs.md).
import { colormap } from './colormap.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

function point(map, id) {
  return [map.points[3 * id], map.points[3 * id + 1], map.points[3 * id + 2]];
}

function cellArray(map, field) {
  const data = map.cellData.find((c) => c.name === field);
  if (!data) throw new Error(`${map.title}: no cell array ${field}`);
  return data;
}

/**
 * One entry per triangle: centroid, area (m²), estimate and standard error
 * (W/m², the error is NaN when the array has a single component).
 */
export function mapCells(map, field) {
  const data = cellArray(map, field);
  return map.polygons.map((ids, c) => {
    const [a, b, d] = ids.slice(0, 3).map((id) => point(map, id));
    return {
      centroid: [0, 1, 2].map((k) => (a[k] + b[k] + d[k]) / 3),
      area: norm(cross(sub(b, a), sub(d, a))) / 2,
      estimate: data.values[c * data.components],
      error: data.components > 1 ? data.values[c * data.components + 1] : NaN,
    };
  });
}

const CSV_HEADER = 'receiver,triangle,x,y,z,area_m2,estimate_W_m2,std_error_W_m2';

/** CSV of the selected cell array of several maps, one row per triangle. */
export function mapsToCsv(maps, field) {
  const rows = [CSV_HEADER];
  for (const map of maps) {
    if (!map.cellData.some((c) => c.name === field)) continue;
    const name = /[",\n]/.test(map.title) ? `"${map.title.replaceAll('"', '""')}"` : map.title;
    mapCells(map, field).forEach((cell, i) => {
      const values = [...cell.centroid, cell.area, cell.estimate, cell.error];
      rows.push([name, i, ...values.map((v) => (Number.isNaN(v) ? '' : String(v)))].join(','));
    });
  }
  return `${rows.join('\n')}\n`;
}

/** Minimum and maximum of the estimates of a cell array. */
export function mapRange(map, field) {
  let min = Infinity;
  let max = -Infinity;
  for (const cell of mapCells(map, field)) {
    min = Math.min(min, cell.estimate);
    max = Math.max(max, cell.estimate);
  }
  return [min, max];
}

/**
 * Totals of a cell array over a map: triangles, area (m²), power (W, the sum
 * of estimate × area, which is the receiver's total for that quantity), mean
 * flux density (power / area) and the extreme estimates.
 *
 * With the number of `realisations`, `powerError` is the standard error of
 * the power. The triangle estimates are correlated: a realisation that
 * crosses the receiver once deposits its weight on one triangle only, so
 * with P_i = E_i A_i and s_i = SE_i A_i,
 *   SE(Σ P_i)² = Σ s_i² + (Σ P_i² − (Σ P_i)²) / N,
 * the second term being the covariances −P_i P_j / N (OPEN_QUESTIONS Q10).
 * Exact when no path crosses the map twice (a planar receiver, unless light
 * comes back to it); `powerErrorExact` is false for a curved receiver
 * (planarity below PLANARITY_WARNING), where it may not hold.
 */
export function mapStats(map, field, { realisations } = {}) {
  let area = 0;
  let power = 0;
  let squares = 0; // Σ P_i²
  let errors = 0; // Σ s_i²
  let min = Infinity;
  let max = -Infinity;
  for (const cell of mapCells(map, field)) {
    const p = cell.estimate * cell.area;
    area += cell.area;
    power += p;
    squares += p * p;
    errors += (cell.error * cell.area) ** 2;
    min = Math.min(min, cell.estimate);
    max = Math.max(max, cell.estimate);
  }
  const powerError =
    realisations > 0 && !Number.isNaN(errors)
      ? Math.sqrt(Math.max(0, errors + (squares - power * power) / realisations))
      : null;
  return {
    triangles: map.polygons.length,
    area,
    power,
    powerError,
    powerErrorExact: powerError !== null && mapPlane(map).planarity >= PLANARITY_WARNING,
    mean: area > 0 ? power / area : 0,
    min,
    max,
  };
}

/** Side a cell array describes: "back" for Back_faces_* arrays, else "front". */
export function fieldSide(field) {
  return /^Back_/i.test(field) ? 'back' : 'front';
}

/**
 * Plane on which a map is drawn: the area weighted mean normal of its
 * triangles (reversed for the back side), so that the chosen side faces the
 * viewer; "up" is +Z projected on the plane (+Y for a horizontal receiver),
 * "right" completes a direct frame. A non planar receiver is projected on
 * that mean plane: `planarity` (|sum of the area vectors| / sum of the areas)
 * is 1 for a plane and drops for curved receivers (≈ 0 for a closed cylinder).
 */
export function mapPlane(map, side = 'front') {
  let n = [0, 0, 0];
  let total = 0;
  for (const ids of map.polygons) {
    const [a, b, d] = ids.slice(0, 3).map((id) => point(map, id));
    const c = cross(sub(b, a), sub(d, a));
    n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]];
    total += norm(c);
  }
  const planarity = total > 0 ? norm(n) / total : 1;
  n = norm(n) > 0 ? scale(n, 1 / norm(n)) : [0, 0, 1];
  if (side === 'back') n = scale(n, -1);
  let up = sub([0, 0, 1], scale(n, n[2]));
  if (norm(up) < 1e-6) up = sub([0, 1, 0], scale(n, n[1]));
  const v = scale(up, 1 / norm(up));
  const u = cross(v, n);
  return { normal: n, u, v, side, planarity };
}

/** Below this planarity, the near and far sides of a receiver overlap in the image. */
export const PLANARITY_WARNING = 0.98;

// Eigenvalues and eigenvectors of a symmetric 3×3 matrix (Jacobi rotations),
// ascending: [{ value, vector }].
function eigenSymmetric(m) {
  const a = m.map((row) => row.slice());
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 50; sweep += 1) {
    const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (off < 1e-15) break;
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const sn = t * c;
      for (let k = 0; k < 3; k += 1) {
        const akp = a[k][p];
        const akq = a[k][q];
        a[k][p] = c * akp - sn * akq;
        a[k][q] = sn * akp + c * akq;
      }
      for (let k = 0; k < 3; k += 1) {
        const apk = a[p][k];
        const aqk = a[q][k];
        a[p][k] = c * apk - sn * aqk;
        a[q][k] = sn * apk + c * aqk;
      }
      for (let k = 0; k < 3; k += 1) {
        const vkp = v[k][p];
        const vkq = v[k][q];
        v[k][p] = c * vkp - sn * vkq;
        v[k][q] = sn * vkp + c * vkq;
      }
    }
  }
  return [0, 1, 2]
    .map((i) => ({ value: a[i][i], vector: [v[0][i], v[1][i], v[2][i]] }))
    .sort((x, y) => x.value - y.value);
}

/**
 * The cylinder a curved map lies on, or null. Its wall is the set of
 * triangles whose normals are perpendicular to one axis; the axis is chosen
 * among candidates (the smallest eigenvector of Σ area n nᵀ, and the cross
 * products of sampled normals) as the one leaving the most area in the wall,
 * which must hold half of the map at least, so that caps (discs at its ends)
 * do not tilt it; then refined on the wall alone. The wall's vertices must
 * lie on a circle around the axis (algebraic fit, within 1 % of the radius).
 * A partial cylinder (an arc) qualifies.
 * Returns { center, axis, e1, e2, radius, wall }: the axis points up (+Z,
 * or its largest component positive), e1, e2, axis a direct frame, `wall` a
 * Uint8Array marking the triangles of the wall (the others are caps).
 */
export function mapCylinder(map) {
  const tris = [];
  let total = 0;
  for (const ids of map.polygons) {
    const [a, b, d] = ids.slice(0, 3).map((id) => point(map, id));
    const c = cross(sub(b, a), sub(d, a));
    const area = norm(c) / 2;
    tris.push({ n: area ? scale(c, 1 / (2 * area)) : [0, 0, 0], area });
    total += area;
  }
  if (!total) return null;
  const tensor = (list) => {
    const m = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    for (const { n, area } of list) {
      for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) m[i][j] += area * n[i] * n[j];
    }
    return eigenSymmetric(m);
  };
  const TOLERANCE = 0.03; // |n · axis| of a wall triangle (about 1.7°)
  const candidates = [tensor(tris)[0].vector];
  const step = Math.max(1, Math.floor(tris.length / 24));
  const sample = tris.filter((t, i) => i % step === 0 && t.area > 0).slice(0, 24);
  for (let i = 0; i < sample.length; i += 1) {
    for (let j = i + 1; j < sample.length; j += 1) {
      const c = cross(sample[i].n, sample[j].n);
      if (norm(c) > 0.1) candidates.push(scale(c, 1 / norm(c)));
    }
  }
  const wallArea = (axis) =>
    tris.reduce((acc, t) => acc + (Math.abs(dot(t.n, axis)) < TOLERANCE ? t.area : 0), 0);
  let axis = candidates[0];
  let best = wallArea(axis);
  for (const c of candidates) {
    const w = wallArea(c);
    if (w > best + 1e-12 * total) [axis, best] = [c, w];
  }
  if (best < 0.5 * total) return null;
  const wallOf = (ax) => Uint8Array.from(tris, (t) => (Math.abs(dot(t.n, ax)) < TOLERANCE ? 1 : 0));
  let wall = wallOf(axis);
  const [smallest, middle] = tensor(tris.filter((_, i) => wall[i]));
  // The wall's normals spread around the axis (not a plane, not a strip).
  if (middle.value < 0.05 * best) return null;
  axis = scale(smallest.vector, 1 / norm(smallest.vector));
  wall = wallOf(axis);
  const k = Math.abs(axis[2]) > 0.1 ? 2 : Math.abs(axis[0]) >= Math.abs(axis[1]) ? 0 : 1;
  if (axis[k] < 0) axis = scale(axis, -1);
  // e1: +X (or +Y) made perpendicular to the axis; e2 = axis × e1.
  let e1 = sub([1, 0, 0], scale(axis, axis[0]));
  if (norm(e1) < 0.1) e1 = sub([0, 1, 0], scale(axis, axis[1]));
  e1 = scale(e1, 1 / norm(e1));
  const e2 = cross(axis, e1);
  // Circle through the wall's vertices in the (e1, e2) plane:
  // x² + y² + D x + E y + F = 0, least squares.
  const ids = new Set();
  map.polygons.forEach((tri, t) => {
    if (wall[t]) for (const id of tri.slice(0, 3)) ids.add(id);
  });
  const ata = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const atb = [0, 0, 0];
  const xy = [];
  for (const i of ids) {
    const p = point(map, i);
    const x = dot(p, e1);
    const y = dot(p, e2);
    xy.push([x, y]);
    const row = [x, y, 1];
    const rhs = -(x * x + y * y);
    for (let r = 0; r < 3; r += 1) {
      atb[r] += row[r] * rhs;
      for (let c = 0; c < 3; c += 1) ata[r][c] += row[r] * row[c];
    }
  }
  const sol = solve3(ata, atb);
  if (!sol) return null;
  const [cx, cy] = [-sol[0] / 2, -sol[1] / 2];
  const r2 = cx * cx + cy * cy - sol[2];
  if (!(r2 > 0)) return null;
  const radius = Math.sqrt(r2);
  const rms = Math.sqrt(
    xy.reduce((acc, [x, y]) => acc + (Math.hypot(x - cx, y - cy) - radius) ** 2, 0) / xy.length,
  );
  if (rms > 0.01 * radius) return null;
  return { center: [0, 1, 2].map((i) => cx * e1[i] + cy * e2[i]), axis, e1, e2, radius, wall };
}

// Solution of a 3×3 linear system (Cramer), or null when singular.
function solve3(a, b) {
  const det = (m) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det(a);
  if (Math.abs(d) < 1e-300) return null;
  return [0, 1, 2].map((k) => det(a.map((row, r) => row.map((v, c) => (c === k ? b[r] : v)))) / d);
}

// An angle in (−π, π].
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a)) || 0;

/**
 * 2D layout of a map, seen from `side` ('front' or 'back'): the (u, v)
 * coordinates in metres of each triangle corner (`corners`, 6 per triangle).
 * - `plane`: a planar receiver, on its plane (mapPlane: up = +Z projected).
 * - `cylinder`: a cylinder or an arc of one, unwrapped: u is the arc length
 *   around the axis (cut where no triangle is; a closed cylinder at −e1, or
 *   opposite the flux when `weights`, one value per triangle, show it
 *   clearly coming from one side, so that it is not split; `cylinder.cut`,
 *   the angle of the cut from e1), v the height along the axis; the
 *   front side seen from
 *   outside, the back side from inside (Solstice's convention for cylinders,
 *   not the winding of the triangles). Caps are discs seen along the axis, above the
 *   wall (top end) or below it.
 * - `projected`: any other shape, projected on its mean plane (near and far
 *   parts may overlap).
 */
export function mapLayout(map, side = 'front', { weights } = {}) {
  const plane = mapPlane(map, side);
  const corners = new Float64Array(map.polygons.length * 6);
  const cylinder = plane.planarity < PLANARITY_WARNING ? mapCylinder(map) : null;
  if (!cylinder) {
    map.polygons.forEach((ids, t) => {
      for (let k = 0; k < 3; k += 1) {
        const p = point(map, ids[k]);
        corners[t * 6 + 2 * k] = dot(p, plane.u);
        corners[t * 6 + 2 * k + 1] = dot(p, plane.v);
      }
    });
    const kind = plane.planarity < PLANARITY_WARNING ? 'projected' : 'plane';
    return { kind, corners, plane, cylinder: null };
  }
  const { center, axis, e1, e2, radius, wall } = cylinder;
  const angle = (p) => {
    const d = sub(p, center);
    return Math.atan2(dot(d, e2), dot(d, e1));
  };
  // Cut in the middle of the widest angular gap between the wall's vertices.
  const wallIds = new Set();
  map.polygons.forEach((ids, t) => {
    if (wall[t]) for (const id of ids.slice(0, 3)) wallIds.add(id);
  });
  const angles = [...wallIds].map((i) => angle(point(map, i))).sort((x, y) => x - y);
  let gap = angles[0] + 2 * Math.PI - angles[angles.length - 1];
  let cut = angles[angles.length - 1] + gap / 2;
  for (let i = 1; i < angles.length; i += 1) {
    if (angles[i] - angles[i - 1] > gap) {
      gap = angles[i] - angles[i - 1];
      cut = (angles[i] + angles[i - 1]) / 2;
    }
  }
  // A closed cylinder (no gap wider than a few slices): cut at −e1 (angle
  // π), from the geometry only, so that maps of the same tube compare at
  // the same u. When the flux clearly comes from one side (|Σ w·dir| >
  // 20 % of Σ w) the cut goes opposite it, so that the lit part stays in
  // one piece, snapped to a multiple of 45° so that it does not follow
  // every small change of the sun or the noise.
  if (gap < 0.5) {
    cut = Math.PI;
    let [wx, wy, sw] = [0, 0, 0];
    if (weights) {
      map.polygons.forEach((ids, t) => {
        if (!wall[t] || !(weights[t] > 0)) return;
        const a = angle(
          [0, 1, 2].map((d) => ids.slice(0, 3).reduce((acc, id) => acc + point(map, id)[d], 0) / 3),
        );
        wx += weights[t] * Math.cos(a);
        wy += weights[t] * Math.sin(a);
        sw += weights[t];
      });
    }
    if (sw > 0 && Math.hypot(wx, wy) > 0.2 * sw) {
      const step = Math.PI / 4;
      cut = Math.round((Math.atan2(wy, wx) + Math.PI) / step) * step;
    }
  }
  const TAU = 2 * Math.PI;
  const wrap = (x) => ((((x - cut) % TAU) + TAU) % TAU) + cut;
  // Solstice's front side of a cylinder is its outside, whatever the
  // winding of the dumped triangles (which points inside: see
  // docs/solstice-outputs.md, fixtures/front-sides.txt). Seen from outside,
  // the angle grows to the right (counter-clockwise about the axis); from
  // inside (back side), to the left.
  const sense = side === 'back' ? -1 : 1;
  let [h0, h1, uMin, uMax] = [Infinity, -Infinity, Infinity, -Infinity];
  map.polygons.forEach((ids, t) => {
    if (!wall[t]) return;
    const ps = ids.slice(0, 3).map((id) => point(map, id));
    const th = ps.map((p) => wrap(angle(p)));
    // A triangle across the cut (closed cylinder): keep its corners together.
    if (Math.max(...th) - Math.min(...th) > Math.PI) {
      for (let k = 0; k < 3; k += 1) if (th[k] < cut + Math.PI) th[k] += TAU;
    }
    for (let k = 0; k < 3; k += 1) {
      const u = sense * radius * (th[k] - cut);
      const v = dot(sub(ps[k], center), axis);
      corners[t * 6 + 2 * k] = u;
      corners[t * 6 + 2 * k + 1] = v;
      [h0, h1, uMin, uMax] = [
        Math.min(h0, v),
        Math.max(h1, v),
        Math.min(uMin, u),
        Math.max(uMax, u),
      ];
    }
  });
  // Caps (the other triangles): discs seen along the axis, above the wall
  // for the top end, below it for the bottom one, centred on the band.
  const middle = (h0 + h1) / 2;
  const uCentre = (uMin + uMax) / 2;
  const spacing = 0.2 * radius;
  map.polygons.forEach((ids, t) => {
    if (wall[t]) return;
    const ps = ids.slice(0, 3).map((id) => point(map, id));
    const top = ps.reduce((acc, p) => acc + dot(sub(p, center), axis), 0) / 3 > middle;
    for (let k = 0; k < 3; k += 1) {
      const d = sub(ps[k], center);
      const x = sense * dot(d, e2);
      const y = dot(d, e1);
      corners[t * 6 + 2 * k] = uCentre + x;
      corners[t * 6 + 2 * k + 1] = top ? h1 + spacing + radius - y : h0 - spacing - radius + y;
    }
  });
  return {
    kind: 'cylinder',
    corners,
    plane,
    cylinder: { ...cylinder, outward: sense > 0, cut: wrapAngle(cut), closed: gap < 0.5 },
  };
}

/**
 * Rasterise a map, seen from the side its cell array describes (fieldSide),
 * laid out flat (mapLayout), into an RGBA image whose longest side is `size`
 * pixels. Pixels outside the receiver are transparent. `range` defaults to
 * the map's own [min, max]; pass a common range to compare several
 * receivers. `palette`: a colormap.js palette name. `maxAspect` stretches
 * the short side of a long map (a tube) so that the image is at most that
 * many times longer than wide (default: true proportions).
 * Returns { width, height, rgba, cells, layout, plane, extent: [width_m,
 * height_m], origin: [u, v] of the top left corner, pixel: [metres per
 * pixel across, metres per pixel up], stretch (≥ 1, of the short side),
 * range }; `cells` holds the triangle of each pixel (-1 outside).
 */
export function rasterizeMap(
  map,
  field,
  {
    size = 800,
    range,
    palette,
    maxAspect = Infinity,
    orient = ORIENT_IDENTITY,
    viewport = null,
    zoom = 1,
    center = null,
  } = {},
) {
  const cells = mapCells(map, field);
  const base = mapLayout(map, fieldSide(field), {
    weights: cells.map((c) => c.estimate * c.area),
  });
  const layout = orientLayout(base, orient);
  const { corners } = layout;
  let [u0, v0, u1, v1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < corners.length; i += 2) {
    u0 = Math.min(u0, corners[i]);
    u1 = Math.max(u1, corners[i]);
    v0 = Math.min(v0, corners[i + 1]);
    v1 = Math.max(v1, corners[i + 1]);
  }
  if (!corners.length) [u0, v0, u1, v1] = [0, 0, 0, 0];
  const extent = [u1 - u0, v1 - v0];
  const long = Math.max(extent[0], extent[1]);
  const short = Math.min(extent[0], extent[1]);
  const stretch = short > 0 && long / short > maxAspect ? long / short / maxAspect : 1;
  const step = long / size || 1;
  // Metres per pixel across (u) and up (v): the short side's pixels smaller.
  let pixel = [extent[0] < long ? step / stretch : step, extent[1] < long ? step / stretch : step];
  let width = Math.max(1, Math.round(extent[0] / pixel[0]));
  let height = Math.max(1, Math.round(extent[1] / pixel[1]));
  const bounds = [u0, v0, u1, v1];
  // A viewport of [width, height] pixels: the map fitted in it at zoom 1,
  // magnified `zoom` times about `center` (view metres, default the middle).
  if (viewport) {
    const k = Math.max(width / viewport[0], height / viewport[1]) / zoom;
    pixel = [pixel[0] * k, pixel[1] * k];
    [width, height] = viewport.map((n) => Math.max(1, Math.round(n)));
    const c = center ?? [(u0 + u1) / 2, (v0 + v1) / 2];
    u0 = c[0] - (width / 2) * pixel[0];
    v1 = c[1] + (height / 2) * pixel[1];
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  const owner = new Int32Array(width * height).fill(-1);
  const [min, max] = range ?? mapRange(map, field);
  const span = max > min ? max - min : 1;
  const eps = 1e-9;

  map.polygons.forEach((ids, c) => {
    // Pixel coordinates: x right, y down; a pixel centre is at (i + 0.5, j + 0.5).
    const [ax, ay, bx, by, cx, cy] = [0, 1, 2].flatMap((k) => [
      (corners[c * 6 + 2 * k] - u0) / pixel[0],
      (v1 - corners[c * 6 + 2 * k + 1]) / pixel[1],
    ]);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < eps) return;
    const color = colormap((cells[c].estimate - min) / span, palette).map((x) =>
      Math.round(x * 255),
    );
    const iMin = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const iMax = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
    const jMin = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const jMax = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let j = jMin; j <= jMax; j += 1) {
      const y = j + 0.5;
      for (let i = iMin; i <= iMax; i += 1) {
        const x = i + 0.5;
        // Barycentric coordinates, inclusive edges so that shared edges leave no gap.
        const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
        const w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -eps || w1 < -eps || w2 < -eps) continue;
        const o = 4 * (j * width + i);
        rgba[o] = color[0];
        rgba[o + 1] = color[1];
        rgba[o + 2] = color[2];
        rgba[o + 3] = 255;
        owner[j * width + i] = c;
      }
    }
  });
  return {
    width,
    height,
    rgba,
    cells: owner,
    layout,
    plane: layout.plane,
    extent,
    origin: [u0, v1],
    pixel,
    stretch,
    range: [min, max],
    bounds,
    orient,
    base,
  };
}

/**
 * Orientation of a 2D view: the matrix [a, b, c, d] taking the layout's
 * (u, v) to the shown (a u + b v, c u + d v): rotations by quarter turns
 * and mirrors only, so its inverse is its transpose.
 */
export const ORIENT_IDENTITY = Object.freeze([1, 0, 0, 1]);
const compose = ([a, b, c, d], [e, f, g, h]) =>
  [a * e + b * g, a * f + b * h, c * e + d * g, c * f + d * h].map((x) => x || 0); // no -0
/** `orient` then a quarter turn clockwise of the image. */
export const rotateOrient = (orient) => compose([0, 1, -1, 0], orient);
/** `orient` then a left-right mirror of the image. */
export const mirrorOrientH = (orient) => compose([-1, 0, 0, 1], orient);
/** `orient` then an up-down mirror of the image. */
export const mirrorOrientV = (orient) => compose([1, 0, 0, -1], orient);

function orientLayout(layout, [a, b, c, d]) {
  if (a === 1 && b === 0 && c === 0 && d === 1) return layout;
  const corners = new Float64Array(layout.corners.length);
  for (let i = 0; i < corners.length; i += 2) {
    const [u, v] = [layout.corners[i], layout.corners[i + 1]];
    corners[i] = a * u + b * v;
    corners[i + 1] = c * u + d * v;
  }
  return { ...layout, corners };
}

/**
 * The 3D directions shown at pixel (x, y) of a raster from rasterizeMap:
 * `right` and `up` on the screen, `out` towards the viewer (right × up).
 * Constant for a plane; on an unwrapped cylinder, right is the tangent
 * there (its wall: caps are not considered) and up the axis. For the
 * orientation marker of the reader.
 */
export function mapFrameAt(image, x, y) {
  const { layout } = image;
  const [a, b, c, d] = image.orient ?? ORIENT_IDENTITY;
  let r0 = layout.plane.u;
  let u0 = layout.plane.v;
  if (layout.kind === 'cylinder') {
    const cyl = layout.cylinder;
    const sense = cyl.outward ? 1 : -1;
    // Back to the layout's u (transpose of the orientation).
    const uView = image.origin[0] + x * image.pixel[0];
    const vView = image.origin[1] - y * image.pixel[1];
    const u = a * uView + c * vView;
    const theta = cyl.cut + u / (sense * cyl.radius);
    r0 = scale(
      [0, 1, 2].map((k) => -Math.sin(theta) * cyl.e1[k] + Math.cos(theta) * cyl.e2[k]),
      sense,
    );
    u0 = cyl.axis;
  }
  const right = [0, 1, 2].map((k) => a * r0[k] + b * u0[k]);
  const up = [0, 1, 2].map((k) => c * r0[k] + d * u0[k]);
  return { right, up, out: cross(right, up) };
}

/**
 * What is under pixel coordinates (x, y) (pixels, fractional) of a raster
 * from rasterizeMap: null outside the receiver, else { cell, u, v (metres in
 * the layout), position ([x, y, z] on the receiver), estimate, error }.
 */
export function mapPointAt(map, field, image, x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  if (i < 0 || j < 0 || i >= image.width || j >= image.height) return null;
  const cell = image.cells[j * image.width + i];
  if (cell < 0) return null;
  const u = image.origin[0] + x * image.pixel[0];
  const v = image.origin[1] - y * image.pixel[1];
  const k = image.layout.corners.subarray(cell * 6, cell * 6 + 6);
  // Barycentric coordinates of (u, v) in the laid out triangle, applied to its 3D corners.
  const det = (k[2] - k[0]) * (k[5] - k[1]) - (k[3] - k[1]) * (k[4] - k[0]);
  const w1 = ((u - k[0]) * (k[5] - k[1]) - (v - k[1]) * (k[4] - k[0])) / det;
  const w2 = ((k[2] - k[0]) * (v - k[1]) - (k[3] - k[1]) * (u - k[0])) / det;
  const w0 = 1 - w1 - w2;
  const ps = map.polygons[cell].slice(0, 3).map((id) => point(map, id));
  const position = [0, 1, 2].map((d) => w0 * ps[0][d] + w1 * ps[1][d] + w2 * ps[2][d]);
  const data = cellArray(map, field);
  return {
    cell,
    u,
    v,
    position,
    estimate: data.values[cell * data.components],
    error: data.components > 1 ? data.values[cell * data.components + 1] : NaN,
  };
}

/**
 * A region of interest in a layout's (u, v) metres: { kind: 'rectangle' or
 * 'ellipse', u0, v0, u1, v1 } (the box; an ellipse is the one inscribed in
 * it). As a convex polygon, counter-clockwise; an ellipse with `segments`
 * sides (area within 0.03 % at 128).
 */
export function roiPolygon(roi, segments = 128) {
  const [u0, u1] = [Math.min(roi.u0, roi.u1), Math.max(roi.u0, roi.u1)];
  const [v0, v1] = [Math.min(roi.v0, roi.v1), Math.max(roi.v0, roi.v1)];
  if (roi.kind !== 'ellipse') {
    return [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
  }
  const [cu, cv, a, b] = [(u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2, (v1 - v0) / 2];
  // Same area as the ellipse: a regular polygon scaled by √(2π/(n sin(2π/n))).
  const k = Math.sqrt((2 * Math.PI) / (segments * Math.sin((2 * Math.PI) / segments)));
  return Array.from({ length: segments }, (_, i) => {
    const t = (2 * Math.PI * i) / segments;
    return [cu + k * a * Math.cos(t), cv + k * b * Math.sin(t)];
  });
}

/** Area of a polygon [[u, v], …], signed (positive counter-clockwise). */
function polygonArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const [p, q] = [poly[i], poly[(i + 1) % poly.length]];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** `poly` clipped by the convex counter-clockwise polygon `clip` (Sutherland–Hodgman). */
function clipConvex(poly, clip) {
  let out = poly;
  for (let i = 0; i < clip.length && out.length; i += 1) {
    const [a, b] = [clip[i], clip[(i + 1) % clip.length]];
    const side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j += 1) {
      const [p, q] = [input[j], input[(j + 1) % input.length]];
      const [sp, sq] = [side(p), side(q)];
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    }
  }
  return out;
}

/**
 * Totals of a cell array inside a region of interest `roi` (roiPolygon) of
 * `layout` (mapLayout, the same side): each triangle counts by the fraction
 * f_i of its laid out area inside the region (planes, unwrapped cylinders
 * and their caps keep areas; a projected receiver only approximately).
 * area = Σ f_i A_i, power = Σ f_i E_i A_i, mean = power / area, min and
 * max over the triangles touched; with `realisations`, the standard error
 * of the power from the triangles' outputs (OPEN_QUESTIONS Q10, with
 * f_i P_i and f_i s_i): exact for whole triangles of a planar receiver,
 * approximate (≈) when a triangle is cut by the edge, or when the receiver
 * is curved (a path may cross it twice: the same criterion as mapStats,
 * mapLayout's 'plane' being planarity >= PLANARITY_WARNING), whatever the
 * region. `whole` and `cut` count the triangles.
 */
export function roiStats(map, field, layout, roi, { realisations } = {}) {
  const clip = roiPolygon(roi);
  const cells = mapCells(map, field);
  let [area, power, squares, errors, whole, cut] = [0, 0, 0, 0, 0, 0];
  let [min, max] = [Infinity, -Infinity];
  const k = layout.corners;
  const [bu0, bu1] = [Math.min(...clip.map((p) => p[0])), Math.max(...clip.map((p) => p[0]))];
  const [bv0, bv1] = [Math.min(...clip.map((p) => p[1])), Math.max(...clip.map((p) => p[1]))];
  cells.forEach((cell, t) => {
    // Bounding boxes first: most triangles of a fine map are far away.
    const [u0, v0, u1, v1, u2, v2] = k.subarray
      ? k.subarray(t * 6, t * 6 + 6)
      : k.slice(t * 6, t * 6 + 6);
    if (
      Math.max(u0, u1, u2) < bu0 ||
      Math.min(u0, u1, u2) > bu1 ||
      Math.max(v0, v1, v2) < bv0 ||
      Math.min(v0, v1, v2) > bv1
    )
      return;
    const tri = [
      [u0, v0],
      [u1, v1],
      [u2, v2],
    ];
    const full = polygonArea(tri);
    if (Math.abs(full) < 1e-300) return;
    // Counter-clockwise for the clipping (a mirrored layout winds the other way).
    const ccw = full > 0 ? tri : tri.slice().reverse();
    const inside = Math.abs(polygonArea(clipConvex(ccw, clip)));
    let f = inside / Math.abs(full);
    if (f < 1e-9) return;
    if (f > 1 - 1e-9) {
      f = 1;
      whole += 1;
    } else cut += 1;
    const p = f * cell.estimate * cell.area;
    area += f * cell.area;
    power += p;
    squares += p * p;
    errors += (f * cell.error * cell.area) ** 2;
    min = Math.min(min, cell.estimate);
    max = Math.max(max, cell.estimate);
  });
  const powerError =
    realisations > 0 && !Number.isNaN(errors) && whole + cut > 0
      ? Math.sqrt(Math.max(0, errors + (squares - power * power) / realisations))
      : null;
  return {
    whole,
    cut,
    area,
    power,
    powerError,
    powerErrorExact: powerError !== null && cut === 0 && layout.kind === 'plane',
    mean: area > 0 ? power / area : 0,
    min: whole + cut ? min : NaN,
    max: whole + cut ? max : NaN,
  };
}

/**
 * Round tick values between `min` and `max`, about `count` of them, on a
 * 1, 2 or 5 × 10ⁿ step: { step, values } (values rounded to the step, no
 * -0). Empty for an empty or reversed interval.
 */
export function niceTicks(min, max, count = 5) {
  if (!(max > min) || !Number.isFinite(min) || !Number.isFinite(max))
    return { step: 0, values: [] };
  const raw = (max - min) / Math.max(1, count);
  const p = 10 ** Math.floor(Math.log10(raw));
  // The smallest round step at least `raw`; a smaller one if that leaves
  // fewer than two ticks (an interval astride a round value).
  const steps = [0.5, 1, 2, 5, 10].map((m) => m * p);
  let i = steps.findIndex((s) => s >= raw * (1 - 1e-9));
  const at = (step) => {
    const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    const values = [];
    for (let k = Math.ceil(min / step - 1e-9); k * step <= max + step * 1e-9; k += 1)
      values.push(+(k * step).toFixed(digits) || 0);
    return { step, values };
  };
  let ticks = at(steps[i]);
  while (ticks.values.length < 2 && i > 0) ticks = at(steps[--i]);
  return ticks;
}

/**
 * Rulers of a raster from rasterizeMap: ticks in metres of the view, the
 * same (u, v) as the reader's "in the view" (the layout's coordinates,
 * turned and mirrored), with their pixel position: `across` along the
 * bottom (x), `up` along the left side (y). About one tick per
 * `spacing` pixels.
 */
export function mapRulers(image, { spacing = 90 } = {}) {
  const { width, height, origin, pixel } = image;
  const u = niceTicks(origin[0], origin[0] + width * pixel[0], Math.max(2, width / spacing));
  const v = niceTicks(origin[1] - height * pixel[1], origin[1], Math.max(2, height / spacing));
  return {
    across: {
      step: u.step,
      ticks: u.values.map((value) => ({ value, x: (value - origin[0]) / pixel[0] })),
    },
    up: {
      step: v.step,
      ticks: v.values.map((value) => ({ value, y: (origin[1] - value) / pixel[1] })),
    },
  };
}

/**
 * The view's directions named from the layout's: with `names` [across, up]
 * of the layout (e.g. ['arc length', 'axis']), what runs across and up in a
 * view turned and mirrored by `orient` (signed: '−axis' runs the other way).
 */
export function orientNames([a, b, c, d], names) {
  // The view's (u', v') = O (u, v): across = a u + b v, up = c u + d v.
  const pick = (x, y) => `${x + y < 0 ? '−' : ''}${names[x !== 0 ? 0 : 1]}`;
  return { across: pick(a, b), up: pick(c, d) };
}
