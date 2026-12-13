// Flux map reader: the receiver maps of a result in 2D, in a dialog over the
// page, one at a time (receiver and quantity chosen in its header). A map is
// laid out flat (fluxmap.js mapLayout: a plane as it is, a cylinder
// unwrapped, other shapes on their mean plane), turned or mirrored at will,
// zoomed and panned (wheel, drag, pinch, keys), and rasterised at the size of
// the view; the pointer reads the triangle under it (estimate ± standard
// error, position). An orientation marker shows the scene axes as seen in
// the view. The palette and the flux unit are the app's; the colour range is
// the reader's own: common to all maps, this map's, or typed.
import { PALETTES, colormapCss } from './colormap.js';
import {
  ORIENT_IDENTITY,
  fieldSide,
  mapFrameAt,
  mapPointAt,
  mapRange,
  mapStats,
  mirrorOrientH,
  mirrorOrientV,
  rasterizeMap,
  roiPolygon,
  roiStats,
  rotateOrient,
} from './fluxmap.js';
import { receiverFrames } from './sceneframes.js';
import { fluxUnit } from './units.js';

const fmt = (x, digits = 4) => {
  if (!Number.isFinite(x)) return '—';
  const a = Math.abs(x);
  if (a !== 0 && (a >= 1e6 || a < 1e-3)) return x.toExponential(digits - 1);
  return x.toLocaleString('en-US', { maximumSignificantDigits: digits });
};
// Lengths in metres: rounding noise (1e-16) shown as 0.
const len = (x) => fmt(Math.abs(x) < 1e-9 ? 0 : x);
const vec = (v) => `(${v.map(len).join(', ')})`;
const fieldLabel = (f) => f.replaceAll('_', ' ');

const LAYOUT_NOTES = {
  plane: (image) =>
    `Planar receiver seen from its ${image.side} side (normal ${vec(image.plane.normal)}).`,
  cylinder: (image) => {
    const c = image.layout.cylinder;
    return (
      `Cylinder unwrapped (radius ${fmt(c.radius)} m, axis ${vec(c.axis)}), seen from ` +
      `${c.outward ? 'outside' : 'inside'}: arc length one way, the axis the other` +
      (c.closed ? `, cut at ${fmt((c.cut * 180) / Math.PI, 3)}° from ${vec(c.e1)}` : '') +
      (c.wall.includes(0) ? '; caps as discs at the ends' : '') +
      '; axes marker for the centre of the view.'
    );
  },
  projected: (image) =>
    `Curved receiver projected on its mean plane (normal ${vec(image.plane.normal)}): near and far parts may overlap.`,
};

// Axes in the marker: x red, y green, z blue; the scene's in capitals.
const COLORS = ['#ff6b6b', '#5fd35f', '#6b9bff'];
const SCENE_AXES = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const MAX_ZOOM = 400;

// Orientation and region of interest chosen per receiver and side, kept
// while the page is open (regions in the layout's metres, not the view's).
const orients = new Map();
const rois = new Map();

let dialog = null;

function build() {
  dialog = document.createElement('dialog');
  dialog.id = 'map-reader';
  dialog.className = 'map-reader';
  dialog.innerHTML = `
    <form method="dialog" class="reader-head">
      <label class="reader-pick">Receiver <select class="reader-map"></select></label>
      <label class="reader-pick">Map <select class="reader-field"></select></label>
      <span class="spacer"></span>
      <button value="close" aria-label="Close the flux map reader">Close</button>
    </form>
    <div class="reader-controls">
      <label>Palette <select class="reader-palette"></select></label>
      <label>Range
        <select class="reader-range">
          <option value="common">Common to all maps</option>
          <option value="map">This map</option>
          <option value="custom">Custom</option>
        </select>
      </label>
      <label>Min <input class="reader-min" type="number" step="any" size="8" /></label>
      <label>Max <input class="reader-max" type="number" step="any" size="8" /> <span class="reader-unit"></span></label>
    </div>
    <div class="reader-controls reader-view">
      <span class="reader-group" role="group" aria-label="Orientation of the map">
        <button type="button" class="reader-rotate" title="Turn the map a quarter turn clockwise">⟳ 90°</button>
        <button type="button" class="reader-flip-h" title="Mirror the map left to right">⇋ Mirror H</button>
        <button type="button" class="reader-flip-v" title="Mirror the map top to bottom">⇵ Mirror V</button>
      </span>
      <span class="reader-group" role="group" aria-label="Zoom">
        <button type="button" class="reader-zoom-out" title="Zoom out (mouse wheel, pinch, or − on the map)">−</button>
        <button type="button" class="reader-zoom-in" title="Zoom in (mouse wheel, pinch, or + on the map)">+</button>
        <button type="button" class="reader-fit" title="Whole map, not turned (or double-click the map)">Reset view</button>
      </span>
      <label>Axes
        <select class="reader-axes">
          <option value="scene">Scene (X, Y, Z)</option>
          <option value="off">Off</option>
        </select>
      </label>
      <label title="Draw a region of interest by dragging on the map: its power, area and flux density">Region
        <select class="reader-tool">
          <option value="pan">None (drag pans)</option>
          <option value="rectangle">Rectangle</option>
          <option value="ellipse">Ellipse</option>
        </select>
      </label>
      <button type="button" class="reader-roi-clear" disabled>Clear region</button>
      <button type="button" class="reader-png" title="This map as a PNG: turned and mirrored as shown, its region drawn and measured, rulers in metres (not zoomed)">PNG</button>
    </div>
    <div class="reader-body">
      <div class="reader-image"><canvas class="reader-canvas" tabindex="0" aria-label="Flux map: drag to pan, wheel or pinch to zoom, arrows and + − with the keyboard"></canvas></div>
      <div class="reader-scale">
        <span class="reader-scale-max"></span>
        <div class="reader-bar"></div>
        <span class="reader-scale-min"></span>
      </div>
    </div>
    <p class="reader-readout">&nbsp;</p>
    <p class="visually-hidden reader-announce" aria-live="polite"></p>
    <p class="muted small reader-note"></p>
    <p class="small reader-stats"></p>
    <p class="small reader-roi" aria-live="polite"></p>`;
  document.body.appendChild(dialog);
  const palette = dialog.querySelector('.reader-palette');
  for (const [name, { label }] of Object.entries(PALETTES)) palette.add(new Option(label, name));
  return dialog;
}

/** Cell arrays of a map (Front/Back faces, Incoming/Absorbed flux). */
const fieldsOf = (map) => map.cellData.map((c) => c.name);

/** [min, max] of `field` over every map holding it (the 3D view's range). */
function commonRange(maps, field) {
  let [min, max] = [Infinity, -Infinity];
  for (const m of maps) {
    if (!fieldsOf(m).includes(field)) continue;
    const [a, b] = mapRange(m, field);
    [min, max] = [Math.min(min, a), Math.max(max, b)];
  }
  return [min, max];
}

/**
 * Draw the orientation marker on `ctx` (CSS pixels) centred on (x0, y0):
 * each of `axes` (three directions in the scene, named `names`) as an arrow
 * of its direction on the screen, or ⊙ / ⊗ when it points towards or away
 * from the viewer.
 */
function drawMarker(ctx, image, x0, y0, axes, names) {
  const frame = mapFrameAt(image, image.width / 2, image.height / 2);
  const [pu, pv] = image.pixel;
  const L = 28;
  ctx.save();
  ctx.fillStyle = 'rgb(0 0 0 / 55%)';
  ctx.beginPath();
  ctx.roundRect(x0 - 46, y0 - 46, 92, 92, 8);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  axes.forEach((axis, k) => {
    const [name, color] = [names[k], COLORS[k]];
    // How much of the axis lies in the view plane, in 3D; its direction on
    // the screen, where pixels per metre differ across and up when the view
    // is stretched.
    const [ar, au] = [dot(axis, frame.right), dot(axis, frame.up)];
    const flat = Math.hypot(ar, au);
    let [dx, dy] = [ar / pu, -au / pv];
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    if (flat < 0.35) {
      // Mostly along the line of sight: towards the viewer ⊙, away ⊗.
      // At the origin, the other arrows start from it.
      const [cx, cy] = [x0, y0];
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      if (dot(axis, frame.out) > 0) {
        ctx.arc(cx, cy, 1.8, 0, 2 * Math.PI);
        ctx.fill();
      } else {
        ctx.moveTo(cx - 4, cy - 4);
        ctx.lineTo(cx + 4, cy + 4);
        ctx.moveTo(cx + 4, cy - 4);
        ctx.lineTo(cx - 4, cy + 4);
        ctx.stroke();
      }
      ctx.fillText(name, cx - 13, cy - 11);
      return;
    }
    const n = Math.hypot(dx, dy);
    [dx, dy] = [(dx / n) * flat, (dy / n) * flat];
    const [x1, y1] = [x0 + L * dx, y0 + L * dy];
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    const a = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - 7 * Math.cos(a - 0.45), y1 - 7 * Math.sin(a - 0.45));
    ctx.lineTo(x1 - 7 * Math.cos(a + 0.45), y1 - 7 * Math.sin(a + 0.45));
    ctx.closePath();
    ctx.fill();
    ctx.fillText(name, x0 + (L + 9) * dx, y0 + (L + 9) * dy);
  });
  ctx.restore();
}

/**
 * Open the reader on `map` (one of `maps`, the maps of a result) for the cell
 * array `field`. `palette` is the current palette name, `onPalette(name)`
 * called when the user picks another one; `unit` the flux unit name
 * (units.js); `realisations` for the power's standard error; `frames` the
 * frames of the scene's entities (sceneframes.js) for the axes marker;
 * `onPng({ map, field, range, orient, roi })` exports the view shown.
 */
export function openMapReader({
  maps,
  map,
  field,
  palette,
  unit,
  onPalette,
  realisations,
  frames = new Map(),
  onPng,
}) {
  const d = dialog ?? build();
  const $ = (sel) => d.querySelector(sel);
  const canvas = $('.reader-canvas');
  const u = fluxUnit(unit);
  const all = maps?.length ? maps : [map];
  const state = { map, field, zoom: 1, center: null };
  let image = null;
  let frame = 0;

  $('.reader-unit').textContent = u.label;
  $('.reader-palette').value = palette;
  $('.reader-range').value = 'common';

  const select = $('.reader-map');
  select.replaceChildren(...all.map((m, i) => new Option(m.title, String(i))));

  // One orientation per receiver (titles are entity paths) and per side:
  // its front and back maps turn independently.
  const key = () => `${state.map.title}\u0000${fieldSide(state.field)}`;
  const orient = () => orients.get(key()) ?? ORIENT_IDENTITY;
  let offered = [];
  const resetView = () => {
    state.zoom = 1;
    state.center = null;
  };

  function draw() {
    cancelAnimationFrame(frame);
    frame = 0;
    const r = range();
    if ($('.reader-range').value !== 'custom') {
      $('.reader-min').value = String(+(r[0] * u.scale).toPrecision(6));
      $('.reader-max').value = String(+(r[1] * u.scale).toPrecision(6));
    }
    const name = $('.reader-palette').value;
    const box = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const viewport = [Math.max(50, box.width), Math.max(50, box.height)].map((n) =>
      Math.round(n * dpr),
    );
    image = rasterizeMap(state.map, state.field, {
      size: 900,
      range: r,
      palette: name,
      maxAspect: 4,
      orient: orient(),
      viewport,
      zoom: state.zoom,
      center: state.center,
    });
    image.side = fieldSide(state.field);
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.putImageData(new ImageData(image.rgba, image.width, image.height), 0, 0);
    const choice = $('.reader-axes').value;
    const marker =
      choice === 'scene'
        ? [SCENE_AXES, ['X', 'Y', 'Z']]
        : choice.startsWith('frame')
          ? [offered[Number(choice.slice(5))].axes, ['x', 'y', 'z']]
          : null;
    const roi = rois.get(key());
    if (roi) {
      // The region's outline, in the view: the layout's (u, v) oriented, then pixels.
      const [a, b, c, dd] = orient();
      ctx.save();
      ctx.beginPath();
      roiPolygon(roi).forEach(([pu, pv], i) => {
        const [vu, vv] = [a * pu + b * pv, c * pu + dd * pv];
        const x = (vu - image.origin[0]) / image.pixel[0];
        const y = (image.origin[1] - vv) / image.pixel[1];
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.closePath();
      ctx.lineWidth = 4 * dpr;
      ctx.strokeStyle = 'rgb(0 0 0 / 70%)';
      ctx.stroke();
      ctx.lineWidth = 2 * dpr;
      ctx.strokeStyle = '#fff';
      ctx.setLineDash([6 * dpr, 4 * dpr]);
      ctx.stroke();
      ctx.restore();
    }
    if (marker?.[0]) {
      ctx.save();
      ctx.scale(dpr, dpr);
      drawMarker(ctx, image, 56, image.height / dpr - 56, ...marker);
      ctx.restore();
    }
    showRoi(roi);
    $('.reader-bar').style.background = colormapCss(16, name).replace('to right', 'to top');
    $('.reader-scale-max').textContent = `${fmt(r[1] * u.scale)} ${u.label}`;
    $('.reader-scale-min').textContent = fmt(r[0] * u.scale);
    const [b0, b1, b2, b3] = image.bounds;
    $('.reader-note').textContent =
      `${LAYOUT_NOTES[image.layout.kind](image)} ${fmt(b2 - b0)} m × ${fmt(b3 - b1)} m` +
      (image.stretch > 1 ? `, the short side stretched ×${fmt(image.stretch, 3)}` : '') +
      (state.zoom > 1 ? `, zoom ×${fmt(state.zoom, 3)}` : '') +
      '.';
  }
  const redraw = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  // Receiver or quantity changed: header, totals, a fresh view.
  function load() {
    const fields = fieldsOf(state.map);
    if (!fields.includes(state.field)) {
      // The same side if the map has it, else its first array.
      state.field = fields.find((f) => fieldSide(f) === fieldSide(state.field)) ?? fields[0];
    }
    select.value = String(all.indexOf(state.map));
    $('.reader-field').replaceChildren(...fields.map((f) => new Option(fieldLabel(f), f)));
    $('.reader-field').value = state.field;
    // Axes: the scene's, or a frame from the receiver up to the scene.
    const axesSelect = $('.reader-axes');
    const previous = axesSelect.selectedOptions[0]?.dataset.label ?? 'scene';
    offered = receiverFrames(frames, state.map.title);
    axesSelect.replaceChildren(
      new Option('Scene (X, Y, Z)', 'scene'),
      ...offered.map((f, i) => {
        const option = new Option(
          f.axes ? `${f.label} (x, y, z)` : `${f.label}: moved by a pivot`,
          `frame${i}`,
        );
        option.dataset.label = f.label;
        option.disabled = !f.axes;
        if (f.note) option.title = `Turned by Solstice for each sun position (${f.note})`;
        return option;
      }),
      new Option('Off', 'off'),
    );
    axesSelect.options[0].dataset.label = 'scene';
    axesSelect.options[axesSelect.options.length - 1].dataset.label = 'off';
    const keep = [...axesSelect.options].find((o) => o.dataset.label === previous && !o.disabled);
    axesSelect.value = keep?.value ?? 'scene';
    const s = mapStats(state.map, state.field, { realisations });
    const flux = (x) => fmt(x * u.scale);
    $('.reader-stats').textContent =
      `${s.triangles.toLocaleString('en-US')} triangles · ${fmt(s.area)} m² · ` +
      `power ${fmt(s.power, 6)}${s.powerError !== null ? ` ± ${s.powerErrorExact ? '' : '≈ '}${fmt(s.powerError)}` : ''} W · ` +
      `flux density mean ${flux(s.mean)}, min ${flux(s.min)}, max ${flux(s.max)} ${u.label}`;
    resetView();
    draw();
  }

  function range() {
    const mode = $('.reader-range').value;
    if (mode === 'common') return commonRange(all, state.field);
    if (mode === 'custom') {
      const min = Number($('.reader-min').value) / u.scale;
      const max = Number($('.reader-max').value) / u.scale;
      if (Number.isFinite(min) && Number.isFinite(max) && max > min) return [min, max];
    }
    return mapRange(state.map, state.field);
  }

  // Pixel of the image under a pointer event, and the view metres there.
  const at = (event) => {
    const box = canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * image.width;
    const y = ((event.clientY - box.top) / box.height) * image.height;
    return {
      x,
      y,
      u: image.origin[0] + x * image.pixel[0],
      v: image.origin[1] - y * image.pixel[1],
    };
  };
  const centre = () => {
    const [b0, b1, b2, b3] = image.bounds;
    return state.center ?? [(b0 + b2) / 2, (b1 + b3) / 2];
  };
  // Zoom by `factor` keeping the view point (pu, pv) where it is on screen.
  const zoomBy = (factor, pu, pv) => {
    const zoom = Math.min(MAX_ZOOM, Math.max(1, state.zoom * factor));
    const f = zoom / state.zoom;
    const [cu, cv] = centre();
    const [qu, qv] = pu === undefined ? [cu, cv] : [pu, pv];
    state.zoom = zoom;
    state.center = zoom === 1 ? null : [qu + (cu - qu) / f, qv + (cv - qv) / f];
    redraw();
  };
  // Pan by (dx, dy) image pixels, the centre kept on the map.
  const panBy = (dx, dy) => {
    if (state.zoom === 1) return;
    const [cu, cv] = centre();
    const [b0, b1, b2, b3] = image.bounds;
    state.center = [
      Math.min(b2, Math.max(b0, cu - dx * image.pixel[0])),
      Math.min(b3, Math.max(b1, cv + dy * image.pixel[1])),
    ];
    redraw();
  };

  // The region's totals, in the flux unit.
  function showRoi(roi) {
    $('.reader-roi-clear').disabled = !roi;
    if (!roi) {
      $('.reader-roi').textContent = '';
      return;
    }
    const [w, h] = [Math.abs(roi.u1 - roi.u0), Math.abs(roi.v1 - roi.v0)];
    const size = `${roi.kind === 'ellipse' ? 'Ellipse' : 'Rectangle'} ${fmt(w)} m × ${fmt(h)} m`;
    if (drawing) {
      // While dragging, the size only: the totals when the pointer is released
      // (a fine map has 10⁵ triangles and more).
      $('.reader-roi').textContent = `${size}: release to measure.`;
      return;
    }
    // Computed once per region, not on every pan or zoom frame.
    if (roiCache.roi !== roi || roiCache.map !== state.map || roiCache.field !== state.field)
      Object.assign(roiCache, {
        roi,
        map: state.map,
        field: state.field,
        stats: roiStats(state.map, state.field, image.base, roi, { realisations }),
      });
    const r = roiCache.stats;
    const flux = (x) => fmt(x * u.scale);
    $('.reader-roi').textContent =
      r.whole + r.cut === 0
        ? `${size}: no triangle of the map inside.`
        : `${size}: ${fmt(r.area)} m² of the receiver · power ${fmt(r.power, 6)}` +
          (r.powerError !== null ? ` ± ${r.powerErrorExact ? '' : '≈ '}${fmt(r.powerError)}` : '') +
          ` W · flux density mean ${flux(r.mean)}, min ${flux(r.min)}, max ${flux(r.max)} ${u.label}` +
          ` · ${r.whole.toLocaleString('en-US')} whole triangles, ${r.cut.toLocaleString('en-US')} cut by the edge (counted by their part inside)`;
  }
  // View metres to the layout's (transpose of the orientation).
  const toLayout = (vu, vv) => {
    const [a, b, c, d] = orient();
    return [a * vu + c * vv, b * vu + d * vv];
  };
  let drawing = null; // the view point where a region drag started
  const roiCache = {};

  const readout = (event) => {
    const p = at(event);
    const hit = mapPointAt(state.map, state.field, image, p.x, p.y);
    $('.reader-readout').textContent = hit
      ? `${fmt(hit.estimate * u.scale)}${Number.isNaN(hit.error) ? '' : ` ± ${fmt(hit.error * u.scale)}`} ${u.label} · ` +
        `triangle ${hit.cell} · at ${vec(hit.position)} m · ` +
        `in the view ${len(hit.u)}, ${len(hit.v)} m`
      : ' ';
  };

  // Pointers down on the map: one drags the view, two pinch it.
  const pointers = new Map();
  let moved = 0;
  canvas.onpointerdown = (event) => {
    canvas.setPointerCapture?.(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) moved = 0;
    const tool = $('.reader-tool').value;
    drawing = pointers.size === 1 && tool !== 'pan' && image ? at(event) : null;
  };
  canvas.onpointermove = (event) => {
    if (!image) return;
    const last = pointers.get(event.pointerId);
    if (!last) {
      readout(event);
      return;
    }
    const ratio = image.width / canvas.getBoundingClientRect().width;
    if (pointers.size === 1 && drawing) {
      // Drawing a region: the box between the start and the pointer.
      moved += Math.abs(event.clientX - last.x) + Math.abs(event.clientY - last.y);
      const p = at(event);
      const [u0, v0] = toLayout(drawing.u, drawing.v);
      const [u1, v1] = toLayout(p.u, p.v);
      if (moved >= 4) {
        rois.set(key(), { kind: $('.reader-tool').value, u0, v0, u1, v1 });
        redraw();
      }
      readout(event);
    } else if (pointers.size === 1) {
      const [dx, dy] = [event.clientX - last.x, event.clientY - last.y];
      moved += Math.abs(dx) + Math.abs(dy);
      panBy(dx * ratio, dy * ratio);
      if (event.pointerType !== 'mouse') readout(event);
    } else if (pointers.size === 2) {
      drawing = null;
      const other = [...pointers].find(([id]) => id !== event.pointerId)[1];
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      moved += 10;
      const mid = at({
        clientX: (event.clientX + other.x) / 2,
        clientY: (event.clientY + other.y) / 2,
      });
      if (before > 0) zoomBy(after / before, mid.u, mid.v);
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };
  canvas.onpointerup = canvas.onpointercancel = (event) => {
    pointers.delete(event.pointerId);
    if (drawing) {
      drawing = null;
      redraw(); // the region's totals
    }
  };
  canvas.onwheel = (event) => {
    event.preventDefault();
    const p = at(event);
    zoomBy(Math.exp(-event.deltaY * 0.0015), p.u, p.v);
  };
  canvas.ondblclick = () => {
    resetView();
    redraw();
  };
  // The readout follows the pointer; screen readers hear it on a click only.
  canvas.onclick = () => {
    if (moved < 4) $('.reader-announce').textContent = $('.reader-readout').textContent;
  };
  canvas.onpointerleave = () => {
    if (!pointers.size) $('.reader-readout').textContent = ' ';
  };
  canvas.onkeydown = (event) => {
    const step = 40;
    const keys = {
      ArrowLeft: () => panBy(step, 0),
      ArrowRight: () => panBy(-step, 0),
      ArrowUp: () => panBy(0, step),
      ArrowDown: () => panBy(0, -step),
      '+': () => zoomBy(1.5),
      '=': () => zoomBy(1.5),
      '-': () => zoomBy(1 / 1.5),
    };
    if (keys[event.key]) {
      event.preventDefault();
      keys[event.key]();
    }
  };

  const turn = (f) => () => {
    orients.set(key(), f(orient()));
    resetView();
    draw();
  };
  $('.reader-rotate').onclick = turn(rotateOrient);
  $('.reader-flip-h').onclick = turn(mirrorOrientH);
  $('.reader-flip-v').onclick = turn(mirrorOrientV);
  $('.reader-zoom-in').onclick = () => zoomBy(1.5);
  $('.reader-zoom-out').onclick = () => zoomBy(1 / 1.5);
  $('.reader-fit').onclick = () => {
    orients.delete(key());
    resetView();
    draw();
  };
  $('.reader-axes').onchange = draw;
  $('.reader-tool').onchange = (e) => {
    canvas.style.cursor = e.target.value === 'pan' ? '' : 'cell';
    // A region already drawn takes the shape chosen.
    const roi = rois.get(key());
    if (roi && e.target.value !== 'pan') {
      rois.set(key(), { ...roi, kind: e.target.value });
      draw();
    }
  };
  $('.reader-png').hidden = !onPng;
  $('.reader-png').onclick = () =>
    onPng?.({
      map: state.map,
      field: state.field,
      range: range(),
      orient: orient(),
      roi: rois.get(key()) ?? null,
    });
  $('.reader-roi-clear').onclick = () => {
    rois.delete(key());
    draw();
  };
  select.onchange = () => {
    state.map = all[Number(select.value)];
    load();
  };
  $('.reader-field').onchange = (e) => {
    state.field = e.target.value;
    load();
  };
  $('.reader-palette').onchange = (e) => {
    onPalette?.(e.target.value);
    draw();
  };
  $('.reader-range').onchange = draw;
  $('.reader-min').oninput = $('.reader-max').oninput = () => {
    $('.reader-range').value = 'custom';
    draw();
  };

  if (!d.open) d.showModal();
  // The view follows the size of the dialog.
  d.resizeObserver?.disconnect();
  d.resizeObserver = new ResizeObserver(redraw);
  d.resizeObserver.observe(canvas.parentElement);
  d.onclose = () => d.resizeObserver.disconnect();
  load();
  return d;
}
