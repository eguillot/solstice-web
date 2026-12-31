import { VIEWPOINTS } from '../viewpoints.js';

// Example projects. Files are bundled as URLs and fetched as bytes so that
// binary assets (e.g. binary STL) work as well as text ones.
const urls = import.meta.glob('./**/*.{yaml,stl,json}', { query: '?url', import: 'default', eager: true });

/** Opened at the first visit: small, with a flux map. */
export const FIRST_EXAMPLE = 'tower-plant';

/**
 * Titles, those of solstice-gui for the examples it has: the kind of plant,
 * its name or what it is, its size, its mirrors (the objects with a mirror
 * side); the same kinds together. Origin and authors are in the header of
 * each file.
 */
export const EXAMPLES = [
  {
    id: 'heliostat-field',
    title: 'Solar tower: small demo, 2 heliostats, 2 mirrors',
    scene: 'heliostat-field.yaml',
    receivers: 'heliostat-field_receiver.yaml',
    files: ['heliostat-field.yaml', 'heliostat-field_receiver.yaml', 'assets/control-room.stl'],
    sun: '180,45',
    realisations: 50000,
  },
  {
    id: 'tower-plant',
    title: 'Solar tower: flux map demo, 12 heliostats, 12 mirrors',
    scene: 'tower-plant.yaml',
    receivers: 'tower-plant_receiver.yaml',
    files: ['tower-plant.yaml', 'tower-plant_receiver.yaml'],
    sun: '270,55',
    realisations: 100000,
  },
  {
    id: 'solar-tower',
    title: 'Solar tower: phyllotaxis field, 393 heliostats, 393 mirrors',
    scene: 'solar-tower.yaml',
    receivers: 'solar-tower_receiver.yaml',
    files: ['solar-tower.yaml', 'solar-tower_receiver.yaml'],
    sun: '270,60',
    realisations: 100000,
  },
  {
    id: 'themis',
    title: 'Solar tower: Thémis, 107 heliostats, 5,564 mirrors',
    scene: 'themis.yaml',
    receivers: 'themis_receiver.yaml',
    files: ['themis.yaml', 'themis_receiver.yaml'],
    sun: '270,45',
    realisations: 100000,
  },
  {
    id: 'pentagonal-field',
    title: 'Solar tower: pentagonal mirrors, 1,971 heliostats, 1,971 mirrors',
    scene: 'pentagonal-field.yaml',
    receivers: 'pentagonal-field_receiver.yaml',
    files: ['pentagonal-field.yaml', 'pentagonal-field_receiver.yaml'],
    sun: '270,67',
    realisations: 100000,
  },
  {
    id: 'ps10-like',
    title: 'Solar tower: PS10-like, 624 heliostats, 17,472 mirrors',
    scene: 'ps10-like.yaml',
    receivers: 'ps10-like_receiver.yaml',
    files: ['ps10-like.yaml', 'ps10-like_receiver.yaml'],
    sun: '270,52.56',
    realisations: 100000,
  },
  {
    id: 'ps20-like',
    title: 'Solar tower: PS20-like, 1,255 heliostats, 35,140 mirrors',
    scene: 'ps20-like.yaml',
    receivers: 'ps20-like_receiver.yaml',
    files: ['ps20-like.yaml', 'ps20-like_receiver.yaml'],
    sun: '270,52.56',
    realisations: 100000,
  },
  {
    id: 'noor3-like',
    title: 'Solar tower: Noor III-like, 7,400 heliostats, 399,600 mirrors',
    scene: 'noor3-like.yaml',
    receivers: 'noor3-like_receiver.yaml',
    files: ['noor3-like.yaml', 'noor3-like_receiver.yaml'],
    sun: '270,58.94',
    realisations: 20000, // 100,000 can need over 4 GB from 4 threads on
  },
  {
    id: 'dunhuang-like',
    title: 'Solar tower: Dunhuang-like, 11,935 heliostats, 417,725 mirrors',
    scene: 'dunhuang-like.yaml',
    receivers: 'dunhuang-like_receiver.yaml',
    files: ['dunhuang-like.yaml', 'dunhuang-like_receiver.yaml'],
    sun: '270,49.86',
    realisations: 20000, // 100,000 can need over 4 GB from 4 threads on
  },
  {
    id: 'beam-down',
    title: 'Beam down: Solstice reference case, 5 heliostats, 6 mirrors',
    scene: 'beam_down.yaml',
    receivers: 'beam_down_receiver.yaml',
    files: ['beam_down.yaml', 'beam_down_receiver.yaml'],
    sun: '90,90',
    realisations: 10000,
  },
  {
    id: 'weizmann-beam-down',
    title: 'Beam down: Weizmann-like, 64 heliostats, 1,220 mirrors',
    scene: 'weizmann-beam-down.yaml',
    receivers: 'weizmann-beam-down_receiver.yaml',
    files: ['weizmann-beam-down.yaml', 'weizmann-beam-down_receiver.yaml'],
    sun: '270,58',
    realisations: 100000,
  },
  {
    id: 'odeillo',
    title: 'Solar furnace: Odeillo, 63 heliostats, 20,666 mirrors',
    scene: 'odeillo.yaml',
    receivers: 'odeillo_receiver.yaml',
    files: ['odeillo.yaml', 'odeillo_receiver.yaml'],
    viewpoints: 'odeillo_viewpoints.json',
    sun: '270,45',
    realisations: 100000,
  },
  {
    id: 'nrel-furnace',
    title: 'Solar furnace: NREL, 1 heliostat, 26 mirrors',
    scene: 'nrel-furnace.yaml',
    receivers: 'nrel-furnace_receiver.yaml',
    files: ['nrel-furnace.yaml', 'nrel-furnace_receiver.yaml'],
    sun: '270,45',
    realisations: 100000,
  },
  {
    id: 'psa-sf60',
    title: 'Solar furnace: PSA SF60, 1 heliostat, 632 mirrors',
    scene: 'psa-sf60.yaml',
    receivers: 'psa-sf60_receiver.yaml',
    files: ['psa-sf60.yaml', 'psa-sf60_receiver.yaml'],
    sun: '270,45',
    realisations: 100000,
  },
  {
    id: 'psi-furnace',
    title: 'Solar furnace: PSI, 1 heliostat, 334 mirrors',
    scene: 'psi-furnace.yaml',
    receivers: 'psi-furnace_receiver.yaml',
    files: ['psi-furnace.yaml', 'psi-furnace_receiver.yaml'],
    sun: '270,45',
    realisations: 100000,
  },
  {
    id: 'dlr-like',
    title: 'Solar furnace: DLR-like, 1 heliostat, 191 mirrors',
    scene: 'dlr-like.yaml',
    receivers: 'dlr-like_receiver.yaml',
    files: ['dlr-like.yaml', 'dlr-like_receiver.yaml'],
    sun: '270,45',
    realisations: 100000,
  },
  {
    id: 'parabolic-dish',
    title: 'Parabolic dish: ideal dish, 1 module, 1 mirror',
    scene: 'parabolic-dish.yaml',
    receivers: 'parabolic-dish_receiver.yaml',
    files: ['parabolic-dish.yaml', 'parabolic-dish_receiver.yaml'],
    sun: '270,45',
    realisations: 100000,
  },
  {
    id: 'microsolr',
    title: 'Parabolic troughs: MICROSOL-R, 3 modules, 3 mirrors',
    scene: 'microsolr.yaml',
    receivers: 'microsolr_receiver.yaml',
    files: [
      'microsolr.yaml',
      'microsolr_receiver.yaml',
      'assets/microsolr/pylon.stl',
      'assets/microsolr/support-tube.stl',
    ],
    sun: '270,40',
    realisations: 100000,
  },
  {
    id: 'rooftop-troughs',
    title: 'Parabolic troughs: small rooftop, 4 modules, 4 mirrors',
    scene: 'rooftop-troughs.yaml',
    receivers: 'rooftop-troughs_receiver.yaml',
    files: ['rooftop-troughs.yaml', 'rooftop-troughs_receiver.yaml'],
    sun: '270,46.4',
    realisations: 100000,
  },
  {
    id: 'andasol1-like',
    title: 'Parabolic troughs: Andasol 1-like, 624 collectors, 209,664 mirrors',
    scene: 'andasol1-like.yaml',
    receivers: 'andasol1-like_receiver.yaml',
    files: ['andasol1-like.yaml', 'andasol1-like_receiver.yaml'],
    sun: '270,52.77',
    realisations: 100000,
  },
  {
    id: 'linear-fresnel',
    title: 'Linear Fresnel: one line, 4 modules, 408 mirrors',
    scene: 'linear-fresnel.yaml',
    receivers: 'linear-fresnel_receiver.yaml',
    files: [
      'linear-fresnel.yaml',
      'linear-fresnel_receiver.yaml',
      'assets/linear-fresnel/dampers.stl',
    ],
    sun: '270,40',
    realisations: 100000,
  },
  {
    id: 'cyi-fresnel',
    title: 'Linear Fresnel: Cyprus Institute, 18 rows, 290 mirrors',
    scene: 'cyi-fresnel.yaml',
    receivers: 'cyi-fresnel_receiver.yaml',
    files: ['cyi-fresnel.yaml', 'cyi-fresnel_receiver.yaml'],
    sun: '270,54.9',
    realisations: 100000,
  },
  {
    id: 'ello',
    title: 'Linear Fresnel: eLLO, 170 modules, 24,140 mirrors',
    scene: 'ello.yaml',
    receivers: 'ello_receiver.yaml',
    files: ['ello.yaml', 'ello_receiver.yaml'],
    sun: '270,47.53',
    realisations: 100000,
  },
];

/** The text of the scene of an example, whose header gives its sources. */
export async function exampleScene({ scene }) {
  const response = await fetch(urls[`./${scene}`]);
  if (!response.ok) throw new Error(`${scene}: ${response.status}`);
  return response.text();
}

export async function loadExample(example) {
  const files = {};
  // [name in the project, bundled file]
  const sources = example.files.map((name) => [name, name]);
  if (example.viewpoints) sources.push([VIEWPOINTS, example.viewpoints]);
  await Promise.all(sources.map(async ([name, source]) => {
    const url = urls[`./${source}`];
    if (!url) throw new Error(`Missing example file: ${source}`);
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    files[name] = bytes;
  }));
  return files;
}
