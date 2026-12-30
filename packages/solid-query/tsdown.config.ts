import { defineConfig } from 'tsdown'
import solid from 'unplugin-solid/rolldown'
import { browserTargets } from './root.tsdown.config.js'
import type { UserConfig } from 'tsdown'

const baseConfig: UserConfig = {
  target: browserTargets,
  platform: 'browser',
  format: 'esm',
  outDir: 'build',
  fixedExtension: false,
}

const environment = (development: boolean) => ({
  NODE_ENV: development ? 'development' : 'production',
  PROD: !development,
  DEV: development,
  SSR: false,
})

export default defineConfig([
  {
    ...baseConfig,
    entry: { index: 'src/index.ts', full: 'src/full.ts' },
    clean: true,
    dts: true,
    env: environment(false),
    minify: {
      compress: {
        dropConsole: true,
        dropDebugger: true,
      },
    },
    plugins: [solid()],
  },
  {
    ...baseConfig,
    entry: { dev: 'src/index.ts', 'full-dev': 'src/full.ts' },
    clean: false,
    dts: false,
    env: environment(true),
    plugins: [solid()],
  },
])
