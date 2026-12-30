import pluginSolid from 'eslint-plugin-solid/configs/typescript'
import { defineConfig } from 'oxlint'
import rootConfig, { sourceTestsConfig } from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, sourceTestsConfig],
  settings: rootConfig.settings,
  plugins: ['react'],
  jsPlugins: ['eslint-plugin-solid'],
  rules: {
    ...pluginSolid.rules,
    'react/self-closing-comp': 'warn',
    'solid/jsx-uses-vars': 'off',
    'solid/self-closing-comp': 'off',
    'solid/reactivity': 'off', // Reads signals outside tracked scopes on purpose (initial snapshots, subscription callbacks)
  },
})
