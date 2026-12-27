import { VIEWPOINTS } from '../viewpoints.js';

// Example projects. Files are bundled as URLs and fetched as bytes so that
// binary assets (e.g. binary STL) work as well as text ones.
const urls = import.meta.glob('./**/*.{yaml,stl,json}', { query: '?url', import: 'default', eager: true });

export const EXAMPLES = [
  {
    id: 'tower-plant',
    title: 'Small tower plant (12 heliostats, flux map)',
    scene: 'tower-plant.yaml',
    receivers: 'tower-plant_receiver.yaml',
    files: ['tower-plant.yaml', 'tower-plant_receiver.yaml'],
    sun: '270,55',
    realisations: 100000,
  },
  {
    id: 'heliostat-field',
    title: 'Heliostat field + STL (solstice-gui)',
    scene: 'heliostat-field.yaml',
    receivers: 'heliostat-field_receiver.yaml',
    files: ['heliostat-field.yaml', 'heliostat-field_receiver.yaml', 'assets/control-room.stl'],
    sun: '180,45',
    realisations: 50000,
  },
  {
    id: 'beam-down',
    title: 'Beam down (Solstice reference case)',
    scene: 'beam_down.yaml',
    receivers: 'beam_down_receiver.yaml',
    files: ['beam_down.yaml', 'beam_down_receiver.yaml'],
    sun: '90,90',
    realisations: 10000,
  },
  {
    id: 'microsolr',
    title: 'Parabolic troughs MICROSOL-R (LABEX SOLSTICE tutorial)',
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
    id: 'linear-fresnel',
    title: 'Linear Fresnel with secondary concentrators (LABEX SOLSTICE tutorial)',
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
    id: 'solar-tower',
    title: 'Solar tower, 393 heliostats in a phyllotaxis layout (LABEX SOLSTICE tutorial)',
    scene: 'solar-tower.yaml',
    receivers: 'solar-tower_receiver.yaml',
    files: ['solar-tower.yaml', 'solar-tower_receiver.yaml'],
    sun: '270,60',
    realisations: 100000,
  },
  {
    id: 'odeillo',
    title: 'Odeillo solar furnace, 20,666 mirrors',
    scene: 'odeillo.yaml',
    receivers: 'odeillo_receiver.yaml',
    files: ['odeillo.yaml', 'odeillo_receiver.yaml'],
    viewpoints: 'odeillo_viewpoints.json',
    sun: '270,45',
    realisations: 100000,
  },
  {
    id: 'themis',
    title: 'Thémis solar tower, 107 heliostats',
    scene: 'themis.yaml',
    receivers: 'themis_receiver.yaml',
    files: ['themis.yaml', 'themis_receiver.yaml'],
    sun: '270,45',
    realisations: 100000,
  },
];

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
