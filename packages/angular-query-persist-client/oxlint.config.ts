import { defineConfig } from 'oxlint'
import rootConfig, { sourceTestsConfig } from './root.oxlint.config.ts'

export default defineConfig({
  extends: [rootConfig, sourceTestsConfig],
  settings: rootConfig.settings,
  rules: {
    'cspell/spellchecker': [
      'warn',
      {
        cspell: {
          ignoreRegExpList: ['\\ɵ.+'],
        },
      },
    ],
  },
})
