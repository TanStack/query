import { defineConfig } from 'oxlint'
import rootConfig, { reactConfig } from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, reactConfig],
  settings: rootConfig.settings,
})
