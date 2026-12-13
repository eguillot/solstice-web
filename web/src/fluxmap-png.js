// PNG export of receiver flux maps: every receiver map holding the selected
// cell array in one image, on one colour scale (the 3D view's), with a colour
// bar, rulers in metres and captions; or one map as the reader shows it
// (turned, mirrored, its region of interest drawn and measured). The
// geometry and colours come from fluxmap.js (pure); this module only lays
// them out on a canvas.
import { colormap } from './colormap.js';
import {
  ORIENT_IDENTITY,
  fieldSide,
  mapFrameAt,
  mapRulers,
  orientNames,
  rasterizeMap,
  roiPolygon,
  roiStats,
} from './fluxmap.js';
import { sunLabel } from './parsers.js';
import { fluxUnit } from './units.js';

const MARGIN = 24;
const BAR_WIDTH = 150;
const LINE = 18;
const MIN_WIDTH = 820;
const GUTTER = 64; // left of a map: the up ruler's labels
const TICK = 5;

const vec = (a) => `(${a.map((x) => +x.toFixed(3)).join(', ')})`;

const fmt = (x, digits = 4) => {
  if (!Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  const a = Math.abs(x);
  return a >= 1e-3 && a < 1e7
    ? (+x.toPrecision(digits)).toLocaleString('en-US')
    : x.toExponential(digits - 1);
};

/**
 * Draw the maps of `result` (one parsed simulation block) for `field` on a
 * canvas. `range` is the common [min, max] colour range (the 3D view's),
 * shown in the flux `unit` (units.js). With `map` (one of the result's),
 * that map only, turned and mirrored by `orient` (fluxmap.js) and with the
 * region of interest `roi` (roiPolygon, in the layout's metres) drawn and
 * measured: the reader's view.
 * Returns the canvas, or null when no map holds the field.
 */
export function drawFluxMaps(
  result,
  field,
  range,
  { palette, unit, map: only = null, orient = ORIENT_IDENTITY, roi = null } = {},
) {
  const u = fluxUnit(unit);
  const maps = (only ? [only] : result.maps).filter((m) =>
    m.cellData.some((c) => c.name === field),
  );
  if (!maps.length) return null;
  const size = maps.length > 1 ? 520 : 760;
  const realisations = result.counts?.realisations;
  const turned = orient.join() !== ORIENT_IDENTITY.join();
  const blocks = maps.map((map) => {
    const image = rasterizeMap(map, field, { size, range, palette, maxAspect: 4, orient });
    const stats = roi ? roiStats(map, field, image.base, roi, { realisations }) : null;
    // Caption lines: extent, then normal (plane), normal and warning
    // (projected) or cylinder and cut (cylinder); two for a region.
    const captions = (image.layout.kind === 'plane' ? 2 : 3) + (stats ? 2 : 0);
    return { map, image, stats, captions };
  });
  const side = fieldSide(field);
  const imagesWidth = Math.max(...blocks.map((b) => b.image.width));
  const blockHeight = (b) => LINE + b.image.height + LINE + 8 + b.captions * LINE + MARGIN;
  const contentHeight = blocks.reduce((h, b) => h + blockHeight(b), 0);
  const barHeight = Math.min(Math.max(blocks[0].image.height, 160), 600);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(MARGIN + GUTTER + imagesWidth + BAR_WIDTH + MARGIN, MIN_WIDTH);
  canvas.height = MARGIN + 2 * LINE + Math.max(contentHeight, barHeight + 2 * LINE) + LINE;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const text = (s, x, y, font = '12px system-ui, sans-serif', color = '#111') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  };

  text(field.replaceAll('_', ' '), MARGIN, MARGIN + 4, 'bold 16px system-ui, sans-serif');
  text(
    `Sun: ${sunLabel(result.sun)}. ` +
      (only
        ? `Receiver map as shown in the reader, colours from ${fmt(blocks[0].image.range[0] * u.scale)} to ${fmt(blocks[0].image.range[1] * u.scale)} ${u.label}.`
        : `${maps.length} receiver map${maps.length > 1 ? 's' : ''}, common colour scale.`),
    MARGIN,
    MARGIN + 4 + LINE,
  );

  let y = MARGIN + 2 * LINE + 12;
  const top = y;
  const x0 = MARGIN + GUTTER;
  for (const { map, image, stats } of blocks) {
    const { width: w, height: h, extent } = image;
    text(map.title, MARGIN, y + 4, 'bold 13px system-ui, sans-serif');
    y += LINE - 6;
    // Composite the raster over the white background (transparent outside the receiver).
    const layer = document.createElement('canvas');
    [layer.width, layer.height] = [w, h];
    layer.getContext('2d').putImageData(new ImageData(image.rgba, w, h), 0, 0);
    ctx.drawImage(layer, x0, y);
    ctx.strokeStyle = '#999';
    ctx.strokeRect(x0 - 0.5, y - 0.5, w + 1, h + 1);
    if (roi) drawRoi(ctx, image, roi, x0, y);
    drawRulers(ctx, image, x0, y, text);
    y += h + LINE + 8 + 12;
    text(
      `${fmt(extent[0])} m × ${fmt(extent[1])} m, seen from the ${side} side` +
        (image.stretch > 1 ? `, the short side stretched ×${fmt(image.stretch, 3)}` : '') +
        '. Rulers: metres in the plane of the map (as the reader shows them).',
      MARGIN,
      y,
    );
    y += LINE;
    const { kind, cylinder } = image.layout;
    if (kind === 'cylinder') {
      const dirs = orientNames(orient, ['arc length', 'axis']);
      text(
        `Cylinder unwrapped: radius ${+cylinder.radius.toPrecision(4)} m, axis ${vec(cylinder.axis)}, ` +
          `seen from ${cylinder.outward ? 'outside' : 'inside'}; across = ${dirs.across}, up = ${dirs.up}` +
          `${turned ? ' (view turned or mirrored)' : ''}.`,
        MARGIN,
        y,
      );
      y += LINE;
      text(
        (cylinder.closed
          ? `Cut at ${Math.round((cylinder.cut * 180) / Math.PI)}° from ${vec(cylinder.e1)}. `
          : '') +
          (turned
            ? 'Caps, if any, as discs beyond the ends of the axis.'
            : 'Caps, if any, as discs above (top end) and below (bottom end).'),
        MARGIN,
        y,
      );
    } else {
      // The directions of the view, turned and mirrored as asked.
      const f = mapFrameAt(image, w / 2, h / 2);
      text(
        `Normal ${vec(image.plane.normal)}, right ${vec(f.right)}, up ${vec(f.up)}` +
          `${turned ? ' (view turned or mirrored)' : ''}.`,
        MARGIN,
        y,
      );
    }
    if (kind === 'projected') {
      y += LINE;
      text(
        'Curved receiver projected on its mean plane: near and far sides overlap (use the CSV).',
        MARGIN,
        y,
        'bold 12px system-ui, sans-serif',
        '#b00020',
      );
    }
    if (stats) {
      const flux = (x) => fmt(x * u.scale);
      const [rw, rh] = [Math.abs(roi.u1 - roi.u0), Math.abs(roi.v1 - roi.v0)];
      y += LINE;
      text(
        `Region (dashed): ${roi.kind === 'ellipse' ? 'ellipse' : 'rectangle'} ${fmt(rw)} m × ${fmt(rh)} m, ` +
          `${fmt(stats.area)} m² of the receiver, power ${fmt(stats.power, 6)}` +
          (stats.powerError !== null
            ? ` ± ${stats.powerErrorExact ? '' : '≈ '}${fmt(stats.powerError)}`
            : '') +
          ' W.',
        MARGIN,
        y,
        'bold 12px system-ui, sans-serif',
      );
      y += LINE;
      text(
        `Flux density mean ${flux(stats.mean)}, min ${flux(stats.min)}, max ${flux(stats.max)} ${u.label}; ` +
          `${stats.whole} whole triangles, ${stats.cut} cut by the edge (counted by their part inside).`,
        MARGIN,
        y,
      );
    }
    y += MARGIN + 6;
  }

  // Colour bar, maximum at the top.
  const [min, max] = blocks[0].image.range;
  const barX = x0 + imagesWidth + 24;
  for (let k = 0; k < barHeight; k += 1) {
    const [r, g, b] = colormap(1 - k / (barHeight - 1), palette).map((v) => Math.round(v * 255));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(barX, top + k, 18, 1);
  }
  ctx.strokeStyle = '#999';
  ctx.strokeRect(barX - 0.5, top - 0.5, 19, barHeight + 1);
  for (let k = 0; k <= 4; k += 1) {
    const value = max - ((max - min) * k) / 4;
    text((value * u.scale).toPrecision(4), barX + 24, top + (barHeight * k) / 4 + 4);
  }
  text(u.label, barX, top + barHeight + LINE);
  if (u.scale !== 1) text(u.title, barX, top + barHeight + 2 * LINE, '11px system-ui', '#666');
  text('Solstice — solstice-web', MARGIN, canvas.height - MARGIN / 2, '11px system-ui', '#666');
  return canvas;
}

/** The region's outline on a map drawn at (x0, y0). */
function drawRoi(ctx, image, roi, x0, y0) {
  const [a, b, c, d] = image.orient;
  ctx.save();
  // Within the map's frame: a region dragged past the receiver's edge.
  ctx.beginPath();
  ctx.rect(x0, y0, image.width, image.height);
  ctx.clip();
  ctx.beginPath();
  roiPolygon(roi).forEach(([pu, pv], i) => {
    const x = x0 + (a * pu + b * pv - image.origin[0]) / image.pixel[0];
    const y = y0 + (image.origin[1] - (c * pu + d * pv)) / image.pixel[1];
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgb(0 0 0 / 70%)';
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#fff';
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.restore();
}

/** Rulers in metres below and left of a map drawn at (x0, y0). */
function drawRulers(ctx, image, x0, y0, text) {
  const { across, up } = mapRulers(image);
  const [w, h] = [image.width, image.height];
  ctx.save();
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const { x } of across.ticks) {
    ctx.moveTo(x0 + Math.round(x) + 0.5, y0 + h + 1);
    ctx.lineTo(x0 + Math.round(x) + 0.5, y0 + h + 1 + TICK);
  }
  for (const { y } of up.ticks) {
    ctx.moveTo(x0 - 1, y0 + Math.round(y) + 0.5);
    ctx.lineTo(x0 - 1 - TICK, y0 + Math.round(y) + 0.5);
  }
  ctx.stroke();
  ctx.textAlign = 'center';
  for (const { x, value } of across.ticks)
    text(fmt(value), x0 + x, y0 + h + TICK + 14, '11px system-ui', '#333');
  ctx.textAlign = 'right';
  for (const { y, value } of up.ticks)
    text(fmt(value), x0 - TICK - 4, y0 + y + 4, '11px system-ui', '#333');
  ctx.textAlign = 'left';
  text('m', x0 + w + 4, y0 + h + TICK + 14, '11px system-ui', '#333');
  ctx.restore();
}
