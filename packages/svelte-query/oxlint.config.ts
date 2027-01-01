import { defineConfig } from 'oxlint'
import rootConfig from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig],
  settings: rootConfig.settings,
  overrides: [
    {
      files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
      rules: {
        // Svelte runes and proxy state produce false positives for this rule.
        'typescript/no-unnecessary-condition': 'off',
      },
    },
  ],
})
