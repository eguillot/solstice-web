// PNG export of receiver flux maps: every receiver map holding the selected
// cell array in one image, on one colour scale (the 3D view's), with a colour
// bar and captions. The geometry and colours come from fluxmap.js (pure);
// this module only lays them out on a canvas.
import { colormap } from './colormap.js';
import { fieldSide, rasterizeMap } from './fluxmap.js';
import { sunLabel } from './parsers.js';
import { fluxUnit } from './units.js';

const MARGIN = 24;
const BAR_WIDTH = 150;
const LINE = 18;
const MIN_WIDTH = 820;

const vec = (a) => `(${a.map((x) => +x.toFixed(3)).join(', ')})`;

/**
 * Draw the maps of `result` (one parsed simulation block) for `field` on a
 * canvas. `range` is the common [min, max] colour range (the 3D view's),
 * shown in the flux `unit` (units.js).
 * Returns the canvas, or null when no map holds the field.
 */
export function drawFluxMaps(result, field, range, { palette, unit } = {}) {
  const u = fluxUnit(unit);
  const maps = result.maps.filter((m) => m.cellData.some((c) => c.name === field));
  if (!maps.length) return null;
  const size = maps.length > 1 ? 520 : 800;
  const blocks = maps.map((map) => {
    const image = rasterizeMap(map, field, { size, range, palette });
    return { map, image, captions: image.layout.kind === 'plane' ? 2 : 3 };
  });
  const side = fieldSide(field);
  const imagesWidth = Math.max(...blocks.map((b) => b.image.width));
  const blockHeight = (b) => LINE + b.image.height + 8 + b.captions * LINE + MARGIN;
  const contentHeight = blocks.reduce((h, b) => h + blockHeight(b), 0);
  const barHeight = Math.min(Math.max(blocks[0].image.height, 160), 600);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(MARGIN * 2 + imagesWidth + BAR_WIDTH, MIN_WIDTH);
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
      `${maps.length} receiver map${maps.length > 1 ? 's' : ''}, common colour scale.`,
    MARGIN,
    MARGIN + 4 + LINE,
  );

  let y = MARGIN + 2 * LINE + 12;
  const top = y;
  for (const { map, image } of blocks) {
    const { width: w, height: h, plane, extent } = image;
    text(map.title, MARGIN, y + 4, 'bold 13px system-ui, sans-serif');
    y += LINE - 6;
    // Composite the raster over the white background (transparent outside the receiver).
    const layer = document.createElement('canvas');
    [layer.width, layer.height] = [w, h];
    layer.getContext('2d').putImageData(new ImageData(image.rgba, w, h), 0, 0);
    ctx.drawImage(layer, MARGIN, y);
    ctx.strokeStyle = '#999';
    ctx.strokeRect(MARGIN - 0.5, y - 0.5, w + 1, h + 1);
    y += h + 8 + 12;
    text(
      `${extent[0].toPrecision(4)} m × ${extent[1].toPrecision(4)} m, seen from the ${side} side.`,
      MARGIN,
      y,
    );
    y += LINE;
    const { kind, cylinder } = image.layout;
    if (kind === 'cylinder') {
      text(
        `Cylinder unwrapped: radius ${+cylinder.radius.toPrecision(4)} m, axis ${vec(cylinder.axis)}, ` +
          `seen from ${cylinder.outward ? 'outside' : 'inside'}; across = arc length, up = along the axis.`,
        MARGIN,
        y,
      );
      y += LINE;
      text(
        (cylinder.closed
          ? `Cut at ${Math.round((cylinder.cut * 180) / Math.PI)}° from ${vec(cylinder.e1)}. `
          : '') + 'Caps, if any, as discs above (top end) and below (bottom end).',
        MARGIN,
        y,
      );
    } else {
      text(`Normal ${vec(plane.normal)}, right ${vec(plane.u)}, up ${vec(plane.v)}.`, MARGIN, y);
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
    y += MARGIN + 6;
  }

  // Colour bar, maximum at the top.
  const [min, max] = blocks[0].image.range;
  const barX = MARGIN + imagesWidth + 24;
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
