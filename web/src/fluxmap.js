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

/**
 * Rasterise a map, seen from the side its cell array describes (fieldSide),
 * into an RGBA image whose longest side is `size` pixels. Pixels outside the
 * receiver are transparent. `range` defaults to the map's own [min, max]; pass
 * a common range to compare several receivers.
 * Returns { width, height, rgba, plane, extent: [width_m, height_m], range }.
 */
export function rasterizeMap(map, field, { size = 800, range } = {}) {
  const cells = mapCells(map, field);
  const plane = mapPlane(map, fieldSide(field));
  const n = map.points.length / 3;
  const uv = new Float64Array(2 * n);
  let [u0, v0, u1, v1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i += 1) {
    const p = point(map, i);
    const pu = dot(p, plane.u);
    const pv = dot(p, plane.v);
    uv[2 * i] = pu;
    uv[2 * i + 1] = pv;
    if (map.polygons.length) {
      u0 = Math.min(u0, pu);
      v0 = Math.min(v0, pv);
      u1 = Math.max(u1, pu);
      v1 = Math.max(v1, pv);
    }
  }
  const extent = [u1 - u0, v1 - v0];
  const pixel = Math.max(extent[0], extent[1]) / size || 1;
  const width = Math.max(1, Math.round(extent[0] / pixel));
  const height = Math.max(1, Math.round(extent[1] / pixel));
  const rgba = new Uint8ClampedArray(width * height * 4);
  const [min, max] = range ?? mapRange(map, field);
  const span = max > min ? max - min : 1;
  // Pixel coordinates: x right, y down; a pixel centre is at (i + 0.5, j + 0.5).
  const px = (id) => [(uv[2 * id] - u0) / pixel, (v1 - uv[2 * id + 1]) / pixel];
  const eps = 1e-9;

  map.polygons.forEach((ids, c) => {
    const [[ax, ay], [bx, by], [cx, cy]] = ids.slice(0, 3).map(px);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < eps) return;
    const color = colormap((cells[c].estimate - min) / span).map((x) => Math.round(x * 255));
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
      }
    }
  });
  return { width, height, rgba, plane, extent, range: [min, max] };
}
