import { defineConfig } from 'oxlint'
import rootConfig, { solidConfig } from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, solidConfig],
  settings: rootConfig.settings,
  rules: {
    'solid/reactivity': 'off', // Reads signals outside tracked scopes on purpose (initial snapshots, subscription callbacks)
  },
})
