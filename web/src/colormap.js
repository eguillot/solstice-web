// The colormap of flux maps (3D view, legend, PNG export). No DOM, no three.js.

// "inferno" colormap control points.
const INFERNO = [
  [0.0, [0.001, 0.0, 0.014]],
  [0.13, [0.122, 0.047, 0.282]],
  [0.25, [0.333, 0.059, 0.427]],
  [0.38, [0.533, 0.133, 0.416]],
  [0.5, [0.729, 0.212, 0.333]],
  [0.63, [0.89, 0.349, 0.2]],
  [0.75, [0.976, 0.549, 0.039]],
  [0.88, [0.976, 0.788, 0.196]],
  [1.0, [0.988, 1.0, 0.643]],
];

export function colormap(t) {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  for (let i = 1; i < INFERNO.length; i += 1) {
    const [x1, c1] = INFERNO[i];
    if (x <= x1) {
      const [x0, c0] = INFERNO[i - 1];
      const u = (x - x0) / (x1 - x0);
      return [0, 1, 2].map((k) => c0[k] + u * (c1[k] - c0[k]));
    }
  }
  return INFERNO[INFERNO.length - 1][1];
}

export function colormapCss(n = 16) {
  const stops = [];
  for (let i = 0; i <= n; i += 1) {
    const [r, g, b] = colormap(i / n).map((v) => Math.round(v * 255));
    stops.push(`rgb(${r},${g},${b}) ${(100 * i) / n}%`);
  }
  return `linear-gradient(to right, ${stops.join(', ')})`;
}
