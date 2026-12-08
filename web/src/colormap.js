// The colour palettes of flux maps (3D view, legend, Results cards, reader,
// PNG export). No DOM, no three.js.
//
// Control points (position, [r, g, b] in 0..1), linearly interpolated.
// inferno, viridis, cividis: matplotlib's colormaps (CC0), sampled from
// lib/matplotlib/_cm_listed.py (v3.9.2); viridis and cividis at 17 stops,
// inferno at the 9 stops the app has always used.

export const PALETTES = {
  inferno: {
    label: 'Inferno',
    stops: [
      [0.0, [0.001, 0.0, 0.014]],
      [0.13, [0.122, 0.047, 0.282]],
      [0.25, [0.333, 0.059, 0.427]],
      [0.38, [0.533, 0.133, 0.416]],
      [0.5, [0.729, 0.212, 0.333]],
      [0.63, [0.89, 0.349, 0.2]],
      [0.75, [0.976, 0.549, 0.039]],
      [0.88, [0.976, 0.788, 0.196]],
      [1.0, [0.988, 1.0, 0.643]],
    ],
  },
  viridis: {
    label: 'Viridis',
    stops: [
      [0.0, [0.267, 0.005, 0.329]],
      [0.0625, [0.282, 0.095, 0.417]],
      [0.125, [0.279, 0.175, 0.483]],
      [0.1875, [0.259, 0.252, 0.525]],
      [0.25, [0.23, 0.322, 0.546]],
      [0.3125, [0.199, 0.388, 0.555]],
      [0.375, [0.173, 0.449, 0.558]],
      [0.4375, [0.149, 0.508, 0.557]],
      [0.5, [0.128, 0.567, 0.551]],
      [0.5625, [0.12, 0.622, 0.535]],
      [0.625, [0.154, 0.68, 0.504]],
      [0.6875, [0.239, 0.736, 0.456]],
      [0.75, [0.361, 0.786, 0.388]],
      [0.8125, [0.506, 0.829, 0.3]],
      [0.875, [0.668, 0.862, 0.196]],
      [0.9375, [0.835, 0.886, 0.103]],
      [1.0, [0.993, 0.906, 0.144]],
    ],
  },
  cividis: {
    label: 'Cividis (colour-blind safe)',
    stops: [
      [0.0, [0.0, 0.135, 0.305]],
      [0.0625, [0.0, 0.179, 0.415]],
      [0.125, [0.103, 0.22, 0.436]],
      [0.1875, [0.195, 0.264, 0.426]],
      [0.25, [0.264, 0.308, 0.423]],
      [0.3125, [0.324, 0.351, 0.426]],
      [0.375, [0.381, 0.395, 0.436]],
      [0.4375, [0.435, 0.44, 0.451]],
      [0.5, [0.489, 0.485, 0.471]],
      [0.5625, [0.544, 0.529, 0.472]],
      [0.625, [0.605, 0.577, 0.464]],
      [0.6875, [0.668, 0.626, 0.449]],
      [0.75, [0.732, 0.677, 0.426]],
      [0.8125, [0.798, 0.731, 0.393]],
      [0.875, [0.866, 0.786, 0.347]],
      [0.9375, [0.937, 0.844, 0.281]],
      [1.0, [0.996, 0.909, 0.218]],
    ],
  },
  greys: {
    label: 'Greys',
    stops: [
      [0.0, [0.0, 0.0, 0.0]],
      [1.0, [1.0, 1.0, 1.0]],
    ],
  },
};

export const DEFAULT_PALETTE = 'inferno';

/** Colour [r, g, b] (0..1) of t in 0..1 (clamped; NaN is 0) in a palette. */
export function colormap(t, palette = DEFAULT_PALETTE) {
  const stops = (PALETTES[palette] ?? PALETTES[DEFAULT_PALETTE]).stops;
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  for (let i = 1; i < stops.length; i += 1) {
    const [x1, c1] = stops[i];
    if (x <= x1) {
      const [x0, c0] = stops[i - 1];
      const u = (x - x0) / (x1 - x0);
      return [0, 1, 2].map((k) => c0[k] + u * (c1[k] - c0[k]));
    }
  }
  return stops[stops.length - 1][1];
}

/** CSS gradient of a palette, left to right. */
export function colormapCss(n = 16, palette = DEFAULT_PALETTE) {
  const stops = [];
  for (let i = 0; i <= n; i += 1) {
    const [r, g, b] = colormap(i / n, palette).map((v) => Math.round(v * 255));
    stops.push(`rgb(${r},${g},${b}) ${(100 * i) / n}%`);
  }
  return `linear-gradient(to right, ${stops.join(', ')})`;
}
