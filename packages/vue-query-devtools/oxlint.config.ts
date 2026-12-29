import { defineConfig } from 'oxlint'
import rootConfig, {
  sourceTestsConfig,
  vueConfig,
} from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, vueConfig, sourceTestsConfig],
  settings: rootConfig.settings,
})
