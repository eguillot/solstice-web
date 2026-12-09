// Flux map reader: one receiver map in 2D, in a dialog over the page. The
// map is laid out flat (fluxmap.js mapLayout: a plane as it is, a cylinder
// unwrapped, other shapes on their mean plane) and rasterised; the pointer
// reads the triangle under it (estimate ± standard error, position). The
// palette is the app's (shared with the 3D view); the colour range is the
// reader's own: the 3D view's common range, this map's, or typed.
import { PALETTES, colormapCss } from './colormap.js';
import { fieldSide, mapPointAt, mapRange, mapStats, rasterizeMap } from './fluxmap.js';

const fmt = (x, digits = 4) => {
  if (!Number.isFinite(x)) return '—';
  const a = Math.abs(x);
  if (a !== 0 && (a >= 1e6 || a < 1e-3)) return x.toExponential(digits - 1);
  return x.toLocaleString('en-US', { maximumSignificantDigits: digits });
};
// Lengths in metres: rounding noise (1e-16) shown as 0.
const len = (x) => fmt(Math.abs(x) < 1e-9 ? 0 : x);
const vec = (v) => `(${v.map(len).join(', ')})`;

const LAYOUT_NOTES = {
  plane: (image) =>
    `Planar receiver seen from its ${image.side} side; right ${vec(image.plane.u)}, up ${vec(image.plane.v)}.`,
  cylinder: (image) => {
    const c = image.layout.cylinder;
    return (
      `Cylinder unwrapped (radius ${fmt(c.radius)} m, axis ${vec(c.axis)}), seen from ` +
      `${c.outward ? 'outside' : 'inside'}: across = arc length, up = along the axis${c.closed ? `, cut at ${fmt((c.cut * 180) / Math.PI, 3)}° from ${vec(c.e1)}` : ''}${c.wall.includes(0) ? '; caps as discs above and below' : ''}.`
    );
  },
  projected: (image) =>
    `Curved receiver projected on its mean plane (normal ${vec(image.plane.normal)}): near and far parts may overlap.`,
};

let dialog = null;

function build() {
  dialog = document.createElement('dialog');
  dialog.id = 'map-reader';
  dialog.className = 'map-reader';
  dialog.innerHTML = `
    <form method="dialog" class="reader-head">
      <strong class="reader-title"></strong>
      <span class="muted reader-field"></span>
      <span class="spacer"></span>
      <button value="close" aria-label="Close the flux map reader">Close</button>
    </form>
    <div class="reader-controls">
      <label>Palette <select class="reader-palette"></select></label>
      <label>Range
        <select class="reader-range">
          <option value="common">Common to all maps (3D view)</option>
          <option value="map">This map</option>
          <option value="custom">Custom</option>
        </select>
      </label>
      <label>Min <input class="reader-min" type="number" step="any" size="8" /></label>
      <label>Max <input class="reader-max" type="number" step="any" size="8" /> W/m²</label>
    </div>
    <div class="reader-body">
      <div class="reader-image"><canvas class="reader-canvas"></canvas></div>
      <div class="reader-scale">
        <span class="reader-scale-max"></span>
        <div class="reader-bar"></div>
        <span class="reader-scale-min"></span>
      </div>
    </div>
    <p class="reader-readout">&nbsp;</p>
    <p class="visually-hidden reader-announce" aria-live="polite"></p>
    <p class="muted small reader-note"></p>
    <p class="small reader-stats"></p>`;
  document.body.appendChild(dialog);
  const palette = dialog.querySelector('.reader-palette');
  for (const [name, { label }] of Object.entries(PALETTES)) palette.add(new Option(label, name));
  return dialog;
}

/**
 * Open the reader on `map` for the cell array `field`. `commonRange` is the
 * 3D view's [min, max]; `palette` the current palette name, `onPalette(name)`
 * called when the user picks another one; `realisations` for the power's
 * standard error.
 */
export function openMapReader({ map, field, commonRange, palette, onPalette, realisations }) {
  const d = dialog ?? build();
  const $ = (sel) => d.querySelector(sel);
  const canvas = $('.reader-canvas');
  const side = fieldSide(field);
  const own = mapRange(map, field);
  let image = null;

  $('.reader-title').textContent = map.title;
  $('.reader-field').textContent = field.replaceAll('_', ' ');
  $('.reader-palette').value = palette;
  $('.reader-range').value = commonRange ? 'common' : 'map';
  const stats = mapStats(map, field, { realisations });
  $('.reader-stats').textContent =
    `${stats.triangles.toLocaleString('en-US')} triangles · ${fmt(stats.area)} m² · ` +
    `power ${fmt(stats.power, 6)}${stats.powerError !== null ? ` ± ${stats.powerErrorExact ? '' : '≈ '}${fmt(stats.powerError)}` : ''} W · ` +
    `flux density mean ${fmt(stats.mean)}, min ${fmt(stats.min)}, max ${fmt(stats.max)} W/m²`;

  const range = () => {
    const mode = $('.reader-range').value;
    if (mode === 'common' && commonRange) return commonRange;
    if (mode === 'custom') {
      const min = Number($('.reader-min').value);
      const max = Number($('.reader-max').value);
      if (Number.isFinite(min) && Number.isFinite(max) && max > min) return [min, max];
    }
    return own;
  };

  const draw = () => {
    const r = range();
    if ($('.reader-range').value !== 'custom') {
      $('.reader-min').value = String(+r[0].toPrecision(6));
      $('.reader-max').value = String(+r[1].toPrecision(6));
    }
    const name = $('.reader-palette').value;
    image = rasterizeMap(map, field, { size: 900, range: r, palette: name, maxAspect: 4 });
    image.side = side;
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, image.width, image.height);
    ctx.putImageData(new ImageData(image.rgba, image.width, image.height), 0, 0);
    $('.reader-bar').style.background = colormapCss(16, name).replace('to right', 'to top');
    $('.reader-scale-max').textContent = `${fmt(r[1])} W/m²`;
    $('.reader-scale-min').textContent = fmt(r[0]);
    $('.reader-note').textContent =
      `${LAYOUT_NOTES[image.layout.kind](image)} ${fmt(image.extent[0])} m × ${fmt(image.extent[1])} m` +
      (image.stretch > 1
        ? `, the short side stretched ×${fmt(image.stretch, 3)} to be readable.`
        : '.');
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

  canvas.onpointermove = (event) => {
    if (!image) return;
    const box = canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * image.width;
    const y = ((event.clientY - box.top) / box.height) * image.height;
    const hit = mapPointAt(map, field, image, x, y);
    $('.reader-readout').textContent = hit
      ? `${fmt(hit.estimate)}${Number.isNaN(hit.error) ? '' : ` ± ${fmt(hit.error)}`} W/m² · ` +
        `triangle ${hit.cell} · at ${vec(hit.position)} m · ` +
        `in the view ${len(hit.u)}, ${len(hit.v)} m`
      : ' ';
  };
  // The readout follows the pointer; screen readers hear it on a click only.
  canvas.onclick = () => {
    $('.reader-announce').textContent = $('.reader-readout').textContent;
  };
  canvas.onpointerleave = () => {
    $('.reader-readout').textContent = ' ';
  };

  draw();
  if (!d.open) d.showModal();
  return d;
}
