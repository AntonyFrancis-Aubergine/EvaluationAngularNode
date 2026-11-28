import js from '@eslint/js';
import angular from 'angular-eslint';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

// TypeScript files only: the templates are inline in the components, and no template rules are enabled.
export default defineConfig({
  files: ['src/**/*.ts'],
  extends: [js.configs.recommended, tseslint.configs.recommended, angular.configs.tsRecommended],
  rules: {
    // the mechanical rules this project enforces; the compiler and the review cover the rest
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'separate-type-imports' }],
    // Off on purpose: the four components keep `ChangeDetectionStrategy.Eager` from the Angular 22
    // migration (D-006). Moving them to OnPush is a behaviour change and has its own backlog item.
    '@angular-eslint/prefer-on-push-component-change-detection': 'off',
  },
});
