import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Vitest runs with `globals: true` (see vitest.config.mjs), so the tests use these without importing them.
const vitestGlobals = {
  describe: 'readonly',
  test: 'readonly',
  it: 'readonly',
  expect: 'readonly',
  beforeAll: 'readonly',
  afterAll: 'readonly',
  beforeEach: 'readonly',
  afterEach: 'readonly',
  vi: 'readonly',
};

export default defineConfig(
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // the mechanical rules this project enforces; `tsc` and the review cover the rest
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'separate-type-imports' }],
      eqeqeq: 'error',
    },
  },
  { files: ['src/**/*.ts', 'scripts/**/*.js'], languageOptions: { globals: globals.node } },
  { files: ['tests/**/*.js', '*.mjs'], languageOptions: { globals: { ...globals.node, ...vitestGlobals } } },
);
