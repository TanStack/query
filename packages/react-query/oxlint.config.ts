import { defineConfig } from 'oxlint'
import rootConfig, { reactConfig } from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, reactConfig],
  settings: rootConfig.settings,
  overrides: [
    {
      files: ['**/__tests__/**'],
      rules: {
        'typescript/no-unnecessary-condition': 'off',
      },
    },
  ],
})
