// @ts-check

import tsParser from '@typescript-eslint/parser'
import pluginSvelte from 'eslint-plugin-svelte'
import { defineConfig } from 'eslint/config'

// Only the Svelte rules, which need the component template; everything else is linted by Oxlint
export default defineConfig([
  ...pluginSvelte.configs['recommended'],
  {
    files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
    languageOptions: {
      parserOptions: {
        parser: tsParser,
        projectService: true,
        extraFileExtensions: ['.svelte'],
      },
    },
  },
  {
    rules: {
      'svelte/block-lang': ['error', { script: ['ts'] }],
      'svelte/no-svelte-internal': 'error',
      // Deprecated and does nothing, but stays in the public type until v6
      'svelte/no-unused-props': [
        'error',
        { ignorePropertyPatterns: ['styleNonce'] },
      ],
      'svelte/valid-compile': 'off',
    },
  },
])
