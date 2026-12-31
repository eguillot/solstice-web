// What the information window says of each example, by id: what it is, what is
// simplified, things to try, origin. A summary of the header of the scene
// file, the first source, which the window shows too; the figures of `tries`
// come from runs (Results, Global results); `table`, optional, is shown after them. No DOM, no import: unit tested.
const GUI = { label: 'solstice-gui', url: 'https://github.com/eguillot/solstice-gui' };
const LABEX = {
  label: 'Solstice tutorials of the LABEX SOLSTICE (PROMES-CNRS)',
  url: 'https://www.labex-solstice.fr/solstice-software/',
};
const GPL = 'GNU GPL v3 or later';
const OWN = `Written for Solstice Web, ${GPL}`;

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
    license: OWN,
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
      'The 1 MW solar furnace of Odeillo (France, PROMES-CNRS): 63 flat heliostats send the light south to a fixed concentrator 54 m wide and 40 m high, which focuses it 18 m in front of it. It takes some seconds to open.',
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
  'ps10-like': {
    summary:
      'A solar tower like PS10 (11 MW, near Seville, Spain), the first commercial one: 624 heliostats of 28 curved mirrors, north of a tower, aim at the opening of a cavity receiver.',
    simplified:
      'The places of the heliostats are computed, not the real ones. All aim at the centre of the opening, so the peak flux is far above the real one. No tower, no cavity.',
    tries: [
      'Directions 270,52.56, then 270,15: the shadow loss goes from nothing to about 9 % of the potential flux.',
      'Directions 270,15, then 180,20, a sun in the west: the cosine factor falls from 0.96 to 0.73.',
    ],
    sources: [
      {
        label: 'R. Osuna et al., SolarPACES 2006 (heliostats, tower)',
        url: 'https://valerianoruiz.wordpress.com/wp-content/uploads/2014/07/15_2006_solarpaces_ps10construction_a4-s3.pdf',
      },
      {
        label: 'C. J. Noone, thesis, MIT (optics, opening)',
        url: 'https://core.ac.uk/download/4434144.pdf',
      },
    ],
    license: OWN,
  },
  'ps20-like': {
    summary:
      'A solar tower like PS20 (20 MW), beside PS10 and twice as large: 1,255 heliostats of 28 curved mirrors and a tower of 165 m.',
    simplified:
      'The places of the heliostats are computed, and the receiver is the opening of PS10 scaled to twice the power. All the heliostats aim at its centre: the peak flux is far above the real one.',
    tries: [
      'Directions 270,52.56, then 270,15: the shadow loss goes from nothing to about 7 % of the potential flux.',
      'Compare with PS10-like at noon: about 113 MW reach the receiver, against 55 MW.',
    ],
    sources: [
      {
        label: 'SolarPACES, NREL (size of the plant)',
        url: 'https://solarpaces.nrel.gov/project/planta-solar-20-ps20',
      },
    ],
    license: OWN,
  },
  'noor3-like': {
    summary:
      'A solar tower like Noor III (150 MW, Ouarzazate, Morocco): 7,400 heliostats of 54 mirrors, 399,600 in all, around a cylindrical receiver at the top of a tower of 250 m. It takes some seconds to open; prefer a computer.',
    simplified:
      'Neither the layout nor the receiver are published: both are computed or assumed. All the heliostats aim at the centre: the peak flux is far above the real one.',
    tries: [
      'Open the flux map in Results: the cylinder is unrolled, and its north side receives the most.',
      'Directions 270,58.94, then 270,15: the shadow loss goes from nothing to about 12 % of the potential flux.',
      'For more than 20,000 realisations, use fewer threads: the memory grows with both, up to a limit of 4 GB, and the simulation then fails.',
    ],
    sources: [
      {
        label: 'SENER (size of the plant)',
        url: 'https://group.sener/wp-content/uploads/2022/05/nooroIII-thermosolar-plant.pdf',
      },
      {
        label: 'Roadmap to Advance Heliostat Technologies, NREL, 2022 (mirrors)',
        url: 'https://docs.nlr.gov/docs/fy22osti/83041.pdf',
      },
    ],
    license: OWN,
  },
  'dunhuang-like': {
    summary:
      'A solar tower like Shouhang Dunhuang (100 MW, Gansu, China): 11,935 heliostats of 35 mirrors around a cylindrical receiver. With 417,725 mirrors, the largest example: it takes some seconds to open; prefer a computer.',
    simplified:
      'The places of the heliostats are computed, not the real ones. All aim at the centre of the receiver: the peak flux is far above the real one.',
    tries: [
      'Directions 270,49.86, then 270,15: the shadow loss goes from nothing to about 15 % of the potential flux.',
      'Tilt one mirror of one heliostat: the header of the scene says how.',
    ],
    table: {
      title: 'Memory of a run, in GB, by realisations and threads',
      head: ['Threads', '1', '2', '3', '4', '8', '16'],
      rows: [
        ['10,000', '1.2', '1.4', '1.4', '1.4', '1.5', '1.6'],
        ['20,000', '1.7', '2.0', '2.2', '2.2', '2.5', '2.5'],
        ['50,000', '2.2', '2.7', '3.2', '3.5', '4.0', 'fails'],
        ['100,000', '2.2', '3.0', '3.7', 'fails', 'fails', 'fails'],
        ['1,000,000', '2.2', '3.0', '4.0', 'fails', 'fails', 'fails'],
      ],
      note: 'Indicative, for one sun position. A run cannot use more than 4 GB: above 20,000 realisations, set Threads to 2.',
    },
    sources: [
      {
        label: 'W. Huang et al., SolarPACES 2023 (CC BY 4.0)',
        url: 'https://doi.org/10.52825/solarpaces.v2i.771',
      },
    ],
    license: OWN,
  },
  'psa-sf60': {
    summary:
      'The solar furnace SF60 of the Plataforma Solar de Almería (Spain): a flat heliostat of 169 mirrors sends the light to a concentrator of 463 spherical hexagons.',
    simplified:
      'The reflectivity and the slope error are fitted to the measured power and peak flux. The distance of the heliostat is assumed. No shutter, no building.',
    tries: [
      'Open the flux map of the focus in Results: about half of the power is within 5 cm of its centre.',
      'In the material of the concentrator, change slope_error from 0.0021 to 0.001: the peak flux doubles, and the power stays the same.',
    ],
    sources: [
      {
        label: 'J. Rodriguez et al., SolarPACES 2022 (CC BY 4.0)',
        url: 'https://doi.org/10.52825/solarpaces.v1i.657',
      },
    ],
    license: OWN,
  },
  'psi-furnace': {
    summary:
      'The solar furnace of the Paul Scherrer Institute (Villigen, Switzerland), no longer in service: a flat heliostat and, on its axis, a paraboloid 8.5 m in diameter covered with rectangular mirrors.',
    simplified:
      'The heliostat is one flat plane: its mirrors are not known. The layout of those of the concentrator is assumed. The reflectivity and the slope error are fitted to 40 kW and 5,000 suns.',
    tries: [
      'Directions 270,20, then 270,65: the power at the focus stays the same, since the heliostat is larger than the concentrator.',
      'In the material of the concentrator, change slope_error from 0.00269 to 0.001: the peak flux is nearly three times higher.',
    ],
    sources: [
      {
        label: 'PSI, leaflet of the solar furnace',
        url: 'https://www.psi.ch/industry/DienstleistungenTabelle/ENE-F26-C-10_en1.pdf',
      },
      {
        label: 'SFERA, access to the PSI (mirrors)',
        url: 'https://sfera.sollab.eu/index.php?page=access_psi',
      },
    ],
    license: OWN,
  },
  'dlr-like': {
    summary:
      'A solar furnace like the one of the DLR (Cologne, Germany): a flat heliostat of 32 mirrors and a concentrator of 159 spherical hexagons, whose focus is beside the beam, not in it.',
    simplified:
      'The angle between the beam and the focus and the layout of the mirrors are assumed. The reflectivity and the slope error are fitted to the published power and flux.',
    tries: [
      'In the 3D view, follow the paths: nothing placed at the focus would shade the concentrator.',
      'In the material of the concentrator, change slope_error from 0.00094 to 0.003: the peak flux is more than three times lower.',
    ],
    sources: [
      {
        label: 'A. Neumann, U. Groer, Solar Energy 58, 1996 (abstract)',
        url: 'https://doi.org/10.1016/S0038-092X(96)00079-5',
      },
      {
        label: 'K.-H. Funken, Solar chemistry using concentrating solar facilities (mirrors)',
        url: 'https://elib.dlr.de/107156/',
      },
    ],
    license: OWN,
  },
  'rooftop-troughs': {
    summary:
      'Four small parabolic troughs of 1 m x 2.5 m on a flat roof, for the heat of a workshop: two rows which follow the elevation of the sun, carried by open wheels centred on the tubes.',
    simplified:
      'It has the size of a real kind of collector, the Solaris of EMS Focus, but its optics are assumed or read by eye on a photograph: its efficiency says nothing about any product. No glass, no stands.',
    tries: [
      'Directions 270,46.4, then 270,23: the south row shades the north one, which absorbs about 22 % less.',
      'Directions 270,46.4, then 225,35: the absorbed flux falls by about 27 %. Without the wheels, which now shade the mirrors, it would be 22 %.',
    ],
    sources: [
      {
        label: 'ADEME, project ARTISOL (demonstrator, pictures of the wheels)',
        url: 'https://recherche.ademe.fr/artisol-projet-rd-apred-2025',
      },
      { label: 'EMS Focus, Solaris', url: 'https://www.emsfocus.fr/concentrateur-solaris.html' },
    ],
    license: OWN,
  },
  'cyi-fresnel': {
    summary:
      'The linear Fresnel collector of the Cyprus Institute, on a roof at Nicosia, for the heating and cooling of a building: 288 narrow mirrors in 18 rows, which follow the sun and light a tube 32 m long.',
    simplified:
      'The profile of the secondary reflector is computed, not the real one. The absorptivity of the tube is fitted to the published efficiency, and holds the loss in the glass.',
    tries: [
      'Directions 270,90: the absorbed flux divided by 184.32 m² and 1,000 W/m² gives the efficiency at normal incidence, about 72 %.',
      'Directions 270,54.9, then 180,30, a sun in the west: the shadow loss goes from about 3 % to 14 % of the potential flux, since the rows shade each other.',
    ],
    sources: [
      {
        label: 'A. C. Montenon, C. Papanicolas, RESEE 2018',
        url: 'https://www.researchgate.net/publication/330259976',
      },
      {
        label: 'J. García-Moreno et al., Solar Energy 292, 2025 (reflectivities)',
        url: 'https://doi.org/10.1016/j.solener.2025.113339',
      },
    ],
    license: OWN,
  },
  'weizmann-beam-down': {
    summary:
      'Beam-down optics like those of the solar tower of the Weizmann Institute (Rehovot, Israel): 64 heliostats aim at a hyperbolic mirror on the side of the tower, which sends the light down to a concentrator near the ground.',
    simplified:
      'The places of the mirrors are read on a small plan and on photographs. The heights of the two focal points are assumed: 450 kW leave the concentrator, against about 650 published.',
    tries: [
      'In the 3D view, follow the paths: heliostat, tower mirror, then several reflections in the concentrator.',
      'In Flux map, compare the entrance and the exit of the concentrator: the light of a disc of 2.2 m leaves by one of 0.44 m.',
      'Directions 270,58, then 270,20: the shadow loss goes from nothing to about 25 % of the potential flux, a third of it from the tower.',
    ],
    sources: [
      {
        label: 'A. Segal, Renew. Energy Environ. Sustain. 1, 2016 (CC BY 4.0)',
        url: 'https://doi.org/10.1051/rees/2016001',
      },
      {
        label: 'CSP World (heliostats, height of the mirror)',
        url: 'https://www.csp-world.com/cspworldmap/weizmann-insttute-science',
      },
    ],
    license: OWN,
  },
  'andasol1-like': {
    summary:
      'Parabolic troughs like those of Andasol 1 (50 MW, Granada, Spain): 312 rows, 624 collectors of 336 glass mirrors, which follow the sun from east to west. It takes some seconds to open; prefer a computer.',
    simplified:
      'The layout of the blocks is not the real one, and the ground is flat. No glass around the tubes: its loss is in the reflectivity of the mirrors.',
    tries: [
      'Directions 0,30, then 0,10, a sun in the east: the rows shade each other, and the shadow loss goes from about 1 % to 43 % of the potential flux.',
      'Directions 270,52.77, then 0,30: the absorbed flux is higher in the morning than at noon at the equinox, since the rows run north to south.',
    ],
    sources: [
      {
        label: 'Solar Millennium, Flagsol (size of the plant)',
        url: 'https://corpora.tika.apache.org/base/docs/govdocs1/299/299469.pdf',
      },
      {
        label: 'DLR (mirrors)',
        url: 'https://elib.dlr.de/98972/1/EGYPRO_Meiser_ICAE2015_final.pdf',
      },
    ],
    license: OWN,
  },
  ello: {
    summary:
      'The linear Fresnel plant eLLO (9 MW, Llo, France) on its slope: 27 lines and 170 modules, each with 14 rows of 10 mirrors and a secondary reflector above its tube.',
    simplified:
      'The lines are placed from a published map, within a few metres. The same profile of slopes is used for all. No glass, no masts, no mountains on the horizon.',
    tries: [
      'Directions 270,47.53, then 270,20: the shadow loss goes from about 1 % to 16 % of the potential flux.',
      'In the 3D view, look at the paths near a tube: some reach it after the secondary reflector.',
    ],
    sources: [
      {
        label: 'E. Montanet et al., Energy 274, 2023',
        url: 'https://doi.org/10.1016/j.energy.2023.127310',
      },
      {
        label: 'V. Grange et al., Data in Brief 69, 2026 (modules)',
        url: 'https://doi.org/10.1016/j.dib.2026.113278',
      },
    ],
    license: OWN,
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
