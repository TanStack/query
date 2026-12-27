import { defineConfig } from 'oxlint'
import rootConfig from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig],
  settings: rootConfig.settings,
  rules: {
    'typescript/no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: '@typescript-eslint/utils',
            allowTypeImports: true,
            message:
              'Its root requires eslint when loaded, which breaks the plugin in oxlint without eslint. Import values from @typescript-eslint/types or @typescript-eslint/utils/eslint-utils.',
          },
        ],
      },
    ],
  },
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
