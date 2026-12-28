import { defineConfig } from 'oxlint'
import rootConfig, { vueConfig } from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, vueConfig],
  settings: rootConfig.settings,
  overrides: [
    {
      files: ['**/*.test.ts*'],
      rules: {
        // `integrations/typescript/compat` checks the tests without the sources,
        // where `import('../useQueryClient')` would be an error
        'vitest/prefer-import-in-mock': 'off',
      },
    },
  ],
})
