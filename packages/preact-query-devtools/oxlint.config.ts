import { defineConfig } from 'oxlint'
import rootConfig, {
  preactConfig,
  sourceTestsConfig,
} from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, preactConfig, sourceTestsConfig],
  env: { ...rootConfig.env, ...preactConfig.env },
  settings: { ...rootConfig.settings, ...preactConfig.settings },
})
