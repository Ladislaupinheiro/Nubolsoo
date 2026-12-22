// Poucas regras, só as que apanham erros: nada por definir, nada por usar, nada comparado à toa.
import js from '@eslint/js';
import globals from 'globals';

const rules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none', ignoreRestSiblings: true }],
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-var': 'error',
  'prefer-const': ['error', { destructuring: 'all' }],
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'no-duplicate-imports': 'error',
  'no-restricted-globals': ['error', { name: 'event', message: 'Usa o evento que a função recebe.' }, { name: 'name', message: 'É o nome da janela, não o teu.' }]
};

export default [
  { ignores: ['node_modules/', 'tests/.saida/', 'site/'] },
  { files: ['js/**/*.js'], languageOptions: { globals: { ...globals.browser } }, rules },
  { files: ['sw.js'], languageOptions: { sourceType: 'script', globals: globals.serviceworker }, rules },
  { files: ['tests/**/*.mjs', 'tools/**/*.mjs', 'eslint.config.js'], languageOptions: { globals: { ...globals.node, document: 'readonly', window: 'readonly', location: 'readonly' } }, rules: { ...rules, 'no-unused-vars': 'off', 'prefer-const': 'off', eqeqeq: 'off' } }
];
