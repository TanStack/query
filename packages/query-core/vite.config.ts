import { configDefaults, defineConfig } from 'vitest/config'
import packageJson from './package.json'

// These delete or redefine `window`/`document`, which a VM context does not allow.
const processTests = ['**/{focusManager,onlineManager}.internal.test.tsx']

export default defineConfig({
  // fix from https://github.com/vitest-dev/vitest/issues/6992#issuecomment-2509408660
  resolve: {
    conditions: ['@tanstack/custom-condition'],
  },
  environments: {
    ssr: {
      resolve: {
        conditions: ['@tanstack/custom-condition'],
      },
    },
  },
  test: {
    name: packageJson.name,
    dir: './src',
    watch: false,
    environment: 'jsdom',
    coverage: {
      enabled: !!process.env.CI,
      provider: 'istanbul',
      include: ['src/**/*'],
      exclude: ['src/__tests__/**', 'src/index.ts', 'src/types.ts'],
    },
    typecheck: { enabled: true },
    restoreMocks: true,
    projects: [
      {
        extends: true,
        test: {
          name: packageJson.name,
          pool: 'vmThreads',
          exclude: [...configDefaults.exclude, ...processTests],
        },
      },
      {
        extends: true,
        test: {
          name: `${packageJson.name}:process`,
          include: processTests,
          typecheck: { enabled: false },
        },
      },
    ],
  },
})
