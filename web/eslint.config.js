import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

const rules = {
  'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  eqeqeq: ['error', 'always'],
};

/** Config of Node.js ES module scripts (also used by ../eslint.config.js). */
export const nodeScripts = (files) => [
  { ignores: ['web/', 'wasm/.work/'] },
  js.configs.recommended,
  {
    files,
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.node },
    rules,
  },
  prettier,
];

export default [
  { ignores: ['dist/', 'public/solstice/', 'node_modules/'] },
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: globals.browser,
    },
    rules,
  },
  {
    files: ['src/**/*.worker.js', 'public/*.js'],
    languageOptions: { globals: { ...globals.worker, ...globals.serviceworker } },
  },
  {
    files: ['*.config.js', '*.mjs', 'tests/**/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  prettier,
];
