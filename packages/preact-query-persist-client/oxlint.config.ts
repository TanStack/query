import { defineConfig } from 'oxlint'
import rootConfig, { preactConfig } from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, preactConfig],
  env: { ...rootConfig.env, ...preactConfig.env },
  settings: { ...rootConfig.settings, ...preactConfig.settings },
})
