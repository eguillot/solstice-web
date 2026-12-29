// What the information window says of each example, by id: what it is, what is
// simplified, things to try, origin. A summary of the header of the scene
// file, the first source, which the window shows too; the figures of `tries`
// come from runs (Results, Global results). No DOM, no import: unit tested.
const GUI = { label: 'solstice-gui', url: 'https://github.com/eguillot/solstice-gui' };
const LABEX = {
  label: 'Solstice tutorials of the LABEX SOLSTICE (PROMES-CNRS)',
  url: 'https://www.labex-solstice.fr/solstice-software/',
};
const GPL = 'GNU GPL v3 or later';

export const ABOUT = {
  'heliostat-field': {
    summary:
      'A tiny plant to discover the scene format: two heliostats made from one template, a tower, a transparent receiver and a control room read from an STL file.',
    tries: [
      'Directions 180,45, then 270,45: the cosine factor goes from 0.83 to 0.99.',
      'The light reaches the back of the receiver: in Flux map, choose Back faces Incoming flux. It has four triangles only; for a finer map, write slices: 30 in the plane of the receiver, above its clip.',
    ],
    sources: [GUI],
    license: GPL,
  },
  'tower-plant': {
    summary:
      'Twelve heliostats north of a 40 m tower, with a flat receiver cut into small cells for its flux map. Small and quick: the project of the first visit.',
    tries: [
      'Directions 270,55, then 270,20: with a low sun, the shadow loss goes from nothing to about 16 % of the potential flux.',
      'Multiply Realisations by 100: the standard errors are divided by about 10, and the flux map is smoother.',
    ],
    sources: [],
    license: `Written for Solstice Web, ${GPL}`,
  },
  'solar-tower': {
    summary:
      'A round field of 393 curved heliostats of 6 m x 6 m, laid out in a phyllotaxis spiral, like the seeds of a sunflower. Each quarter of the field aims at its own point of a cylindrical receiver.',
    simplified:
      'A generic field, not a real plant. The tutorial also gives other layouts: MUEEN, radial staggered, corn field.',
    tries: [
      'Open the flux map in Results: the cylinder is unrolled, with one spot for each quarter of the field.',
      'Directions 270,60, then 270,15: the shadow loss goes from nearly nothing to about 14 % of the potential flux.',
    ],
    sources: [
      LABEX,
      { label: 'Layout: C. J. Noone, M. Torrilhon, A. Mitsos, Solar Energy 86, 2012' },
    ],
    license: `© CNRS 2018, ${GPL}`,
  },
  themis: {
    summary:
      'The Thémis solar tower at Targasonne (France): the 107 heliostats operated by PROMES-CNRS, of 9 modules and 52 mirrors each, aimed at the main focal point, 86 m above the foot of the tower.',
    simplified:
      'Each heliostat is focused at its own distance, while the real ones are adjusted by hand. Average reflectivity of clean mirrors. The tower and its head are plain, and reflect nothing.',
    tries: [
      'Directions 270,45, then 270,15: the shadow loss goes from about 2.5 % to 15 % of the potential flux.',
      'Aim some heliostats at Mini-Pégase, the second focal point: the comments of the receivers file say how.',
    ],
    sources: [
      {
        label: 'E. Guillot, Thémis solar tower plant: a short technical description, 2026 (CC BY 4.0)',
        url: 'https://doi.org/10.5281/zenodo.25632549',
      },
      {
        label: 'F. Hénault, thesis, 1987, chapter II (mirrors)',
        url: 'http://francois.henault.free.fr/odeillo/these/chap2.pdf',
      },
      {
        label: 'A. Sánchez-González et al., Solar Energy 150, 2017 (slope error)',
        url: 'https://hal.science/hal-03368189v1',
      },
      { label: 'Drawings and photographs of PROMES-CNRS, not public (tower)' },
      GUI,
    ],
    license: GPL,
  },
  'pentagonal-field': {
    summary:
      'The field of the benchmark of Tonatiuh++, another ray tracer: 1,971 heliostats of one pentagonal mirror of 37 m², north of an 80 m tower, on a flat tilted receiver. Each heliostat turns first about the line from its centre to the receiver.',
    simplified:
      'Not a real plant. Each mirror has one focal length here and two in the source. The posts of the heliostats are left out. The header compares the result with the published one.',
    tries: [
      'Directions 270,67, then 270,15: the shadow loss goes from nearly nothing to about 38 % of the potential flux.',
      'Open the flux map in Results: about 80 % of the power is within 2 m of its centre.',
    ],
    sources: [
      {
        label: 'M. J. Blanco Muriel, Tonatiuh++ Benchmark v1, 2026 (CC BY 4.0), converted',
        url: 'https://doi.org/10.5281/zenodo.20395329',
      },
      GUI,
    ],
    license: 'CC BY 4.0, as the source',
  },
  'beam-down': {
    summary:
      'Five heliostats aim at a hyperbolic mirror at the top of a tower, which sends the light down to a receiver near the ground. A reference case of Solstice, whose expected result is in the header.',
    simplified: 'Perfect mirrors and a DNI of 1 W/m²: the fluxes are only of use as ratios.',
    tries: [
      'In the 3D view, follow the paths: two reflections before the receiver.',
      'Directions 90,90, then 270,60: the light that misses the receivers goes from nothing to about 6 % of the potential flux.',
    ],
    sources: [{ label: 'Solstice, beam_down.yaml', url: 'https://gitlab.com/meso-star/solstice' }],
    license: `|Méso|Star> and CNRS, ${GPL}. The receiver is cut into cells here, for its flux map`,
  },
  odeillo: {
    summary:
      'The 1 MW solar furnace of Odeillo (France, PROMES-CNRS): 63 flat heliostats send the light south to a fixed concentrator 54 m wide and 40 m high, which focuses it 18 m in front of it. The largest example: it takes some seconds to open.',
    simplified:
      'The slope error of the concentrator is fitted to the peak flux of the real furnace, about 10 MW/m², not measured. The reflectivities date from the 1980s. The buildings are plain blocks which reflect nothing.',
    tries: [
      'In the 3D view, choose the viewpoint Front of the focus, then fly around the focus building.',
      'Open the flux map of the focus in Results: about 80 % of the power is within 30 cm of its centre.',
      'Directions 270,45, then 270,20: some heliostats now shade others, about 5 % of the potential flux.',
    ],
    sources: [
      {
        label: 'B. Rivoire, PROMES-CNRS, field plan of the heliostats (CC BY 4.0)',
        url: 'https://zenodo.org/records/8005925',
      },
      {
        label: 'F. Hénault, thesis, 1987, annex IV (concentrator)',
        url: 'http://francois.henault.free.fr/odeillo/these/annexes.pdf',
      },
      { label: 'Figures of PROMES-CNRS, not public (facets, focus building)' },
      GUI,
    ],
    license: GPL,
  },
  'nrel-furnace': {
    summary:
      'A solar furnace of about 10 kW with one flat heliostat: 25 hexagonal mirrors concentrate the light on a target 7 m away, beside the beam of the heliostat.',
    simplified:
      'The source does not name the furnace; its dimensions are those of the High-Flux Solar Furnace of NREL (Golden, Colorado). The heliostat is one flat mirror. The target receives 8.7 kW, where NREL announces 10 kW.',
    tries: [
      'Open the flux map in Results: nearly 90 % of the power is within 5 cm of its centre.',
      'In the scene, raise slope_error of concentrator_mirror from 0.000206155 to 0.002: the target receives as much, but the peak flux is halved.',
    ],
    sources: [
      {
        label: 'Tonatiuh, SolarFurnace_normal.tnh (© 2008 Tonatiuh Software Development Team), converted',
        url: 'https://github.com/iat-cener/tonatiuh',
      },
      { label: 'NREL, dimensions of the furnace', url: 'https://www.nrel.gov/csp/facility-hfsf-specs' },
      GUI,
    ],
    license: GPL,
  },
  'parabolic-dish': {
    summary:
      'An ideal parabolic dish, 10 m wide, which follows the sun, and a black disc of 12 cm at its focus. A first check of a simulation: the right answers are known, and in the header.',
    simplified: 'A perfect mirror, without slope error nor absorption: no real dish does as well.',
    tries: [
      'Directions 270,45, then any other: the disc absorbs 78.5 kW, π (5² − 0.06²) at 1000 W/m², whatever the sun.',
      'In the scene, raise slope_error of the mirror from 0 to 0.002: the spot becomes wider than the disc, which loses about 20 % of the power.',
    ],
    sources: [
      {
        label: 'Dimensions: tutorial “Parabolic dish” of Tonatiuh',
        url: 'https://github.com/iat-cener/tonatiuh',
      },
      GUI,
    ],
    license: GPL,
  },
  microsolr: {
    summary:
      'Three parabolic troughs of the MICROSOL-R facility (PROMES-CNRS): mirrors which follow the sun around one axis, steel tubes in glass envelopes, pylons and supports read from STL files.',
    tries: [
      'Compare the flux maps of the three tubes in Results: the first tube absorbs about half as much as the others, and one of its ends stays dark.',
      'Directions 270,40, then 180,40: the absorbed flux falls by about 20 %.',
    ],
    sources: [
      LABEX,
      {
        label: 'MICROSOL-R, Equipex SOCRATE',
        url: 'http://www.equipex-socrate.fr/equipements/microsol-r.html',
      },
    ],
    license: `© CNRS 2017, ${GPL}`,
  },
  'linear-fresnel': {
    summary:
      'One line of four modules of narrow flat mirrors, which follow the sun around one axis and light a fixed tube. A secondary concentrator above the tube takes back part of what misses it.',
    simplified: 'The secondary concentrator is arbitrary, not the optimised one of the article.',
    tries: [
      'In the 3D view, look at the paths near a tube: some reach it after the secondary concentrator.',
      'Directions 270,40, then 180,40, along the line: the absorbed flux falls by about 40 %.',
    ],
    sources: [
      LABEX,
      {
        label: 'Parameters: G. Zhu, Solar Energy 144, 2017',
        url: 'https://doi.org/10.1016/j.solener.2017.01.005',
      },
    ],
    license: `© CNRS 2018, ${GPL}`,
  },
};

/** The comments at the top of a scene file, without their # nor their rules. */
export function sceneHeader(text) {
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('#')) break;
    if (!/^#[\s#=-]*$/.test(line)) lines.push(line.replace(/^# ?/, '').trimEnd());
    else if (lines.length && lines.at(-1)) lines.push('');
  }
  return lines.join('\n').trim();
}
