import { defineConfig } from 'oxlint'
import rootConfig, {
  reactConfig,
  sourceTestsConfig,
} from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, reactConfig, sourceTestsConfig],
  settings: rootConfig.settings,
})
