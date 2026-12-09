// Unit of the flux densities shown by the app: W/m² (Solstice's own) or
// suns (1 sun = 1000 W/m², the usual unit of concentration). A display
// setting only: Solstice's outputs and the CSV exports stay in W/m².

export const FLUX_UNITS = {
  'W/m2': { label: 'W/m²', scale: 1, title: 'Watts per square metre (Solstice outputs)' },
  suns: { label: 'suns', scale: 1e-3, title: '1 sun = 1000 W/m²' },
};
export const DEFAULT_FLUX_UNIT = 'W/m2';

/** The unit named `name` ({ label, scale, title }), W/m² when unknown. */
export function fluxUnit(name) {
  return FLUX_UNITS[Object.hasOwn(FLUX_UNITS, name) ? name : DEFAULT_FLUX_UNIT];
}
