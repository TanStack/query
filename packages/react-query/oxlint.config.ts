import pluginReact from '@eslint-react/eslint-plugin'
import { defineConfig } from 'oxlint'
import rootConfig, { reactJsxOverride } from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig],
  settings: rootConfig.settings,
  plugins: ['react'],
  jsPlugins: ['@eslint-react/eslint-plugin'],
  rules: {
    'react/error-boundaries': 'error',
    'react/exhaustive-deps': 'error',
    'react/globals': 'error',
    'react/immutability': 'error',
    'react/incompatible-library': 'error',
    'react/jsx-no-comment-textnodes': 'warn',
    'react/no-clone-element': 'warn',
    'react/no-namespace': 'error',
    'react/no-react-children': 'warn',
    'react/preserve-manual-memoization': 'error',
    'react/purity': 'error',
    'react/refs': 'error',
    'react/rules-of-hooks': 'error',
    'react/set-state-in-effect': 'error',
    'react/set-state-in-render': 'error',
    'react/static-components': 'error',
    'react/unsupported-syntax': 'error',
    'react/use-memo': 'error',
    ...pluginReact.configs.recommended.rules,
    '@eslint-react/no-context-provider': 'off', // We need to be React 18 compatible
    '@eslint-react/no-use-context': 'off', // We need to be React 18 compatible
    // Covered by Oxlint's native 'react' plugin
    '@eslint-react/error-boundaries': 'off',
    '@eslint-react/exhaustive-deps': 'off',
    '@eslint-react/globals': 'off',
    '@eslint-react/immutability': 'off',
    '@eslint-react/jsx-no-comment-textnodes': 'off',
    '@eslint-react/jsx-no-namespace': 'off',
    '@eslint-react/no-clone-element': 'off',
    '@eslint-react/purity': 'off',
    '@eslint-react/refs': 'off',
    '@eslint-react/rules-of-hooks': 'off',
    '@eslint-react/set-state-in-effect': 'off',
    '@eslint-react/set-state-in-render': 'off',
    '@eslint-react/static-components': 'off',
    '@eslint-react/unsupported-syntax': 'off',
    '@eslint-react/use-memo': 'off',
    // Covered by react/no-react-children
    '@eslint-react/no-children-count': 'off',
    '@eslint-react/no-children-for-each': 'off',
    '@eslint-react/no-children-map': 'off',
    '@eslint-react/no-children-only': 'off',
    '@eslint-react/no-children-to-array': 'off',
  },
  overrides: [
    reactJsxOverride,
    {
      files: ['**/__tests__/**'],
      rules: {
        'typescript/no-unnecessary-condition': 'off',
      },
    },
  ],
})
