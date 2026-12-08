// ESLint for the Node.js scripts outside web/ (AUD-06): the sun position
// check and the CLI wrapper of the WebAssembly build. Run by `npm run lint`
// in web/, with web's ESLint and settings (web/eslint.config.js).
import { nodeScripts } from './web/eslint.config.js';

export default nodeScripts(['eslint.config.js', 'tests/*.mjs', 'wasm/*.mjs']);
