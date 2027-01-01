import { defineConfig } from 'oxlint'
import rootConfig, { sourceTestsConfig } from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, sourceTestsConfig],
  settings: rootConfig.settings,
  overrides: [
    {
      files: ['**/*.spec.ts*', '**/*.test.ts*', '**/*.test-d.ts*'],
      rules: {
        'vitest/expect-expect': [
          'warn',
          { assertFunctionNames: ['expect', 'expectArrayEqualIgnoreOrder'] },
        ],
        'vitest/require-hook': [
          'error',
          {
            allowedFunctionCalls: [
              'ruleTester.run',
              'ruleTesterTypeChecked.run',
            ],
          },
        ],
      },
    },
  ],
})
