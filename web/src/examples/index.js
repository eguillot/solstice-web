// Example projects. Files are bundled as URLs and fetched as bytes so that
// binary assets (e.g. binary STL) work as well as text ones.
const urls = import.meta.glob('./**/*.{yaml,stl}', { query: '?url', import: 'default', eager: true });

export const EXAMPLES = [
  {
    id: 'tour-centrale',
    title: 'Mini centrale à tour (12 héliostats, carte de flux)',
    scene: 'tour-centrale.yaml',
    receivers: 'tour-centrale_receiver.yaml',
    files: ['tour-centrale.yaml', 'tour-centrale_receiver.yaml'],
    sun: '270,55',
    realisations: 100000,
  },
  {
    id: 'heliostat-field',
    title: 'Champ d’héliostats + STL (solstice-gui)',
    scene: 'heliostat-field.yaml',
    receivers: 'heliostat-field_receiver.yaml',
    files: ['heliostat-field.yaml', 'heliostat-field_receiver.yaml', 'assets/control-room.stl'],
    sun: '180,45',
    realisations: 50000,
  },
  {
    id: 'beam-down',
    title: 'Beam down (test de référence Solstice)',
    scene: 'beam_down.yaml',
    receivers: 'beam_down_receiver.yaml',
    files: ['beam_down.yaml', 'beam_down_receiver.yaml'],
    sun: '90,90',
    realisations: 10000,
  },
];

export async function loadExample(example) {
  const files = {};
  await Promise.all(example.files.map(async (name) => {
    const url = urls[`./${name}`];
    if (!url) throw new Error(`Fichier d'exemple manquant : ${name}`);
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    files[name] = bytes;
  }));
  return files;
}
