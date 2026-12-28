import { afterEach, vi } from 'vitest'

vi.mock('vue-demi', async () => {
  const vue = await vi.importActual('vue-demi')
  return {
    ...(vue as any),
    inject: vi.fn(),
    provide: vi.fn(),
    onScopeDispose: vi.fn(),
    getCurrentInstance: vi.fn(() => ({ proxy: {} })),
    hasInjectionContext: vi.fn(() => true),
  }
})

// `unstubEnvs` only resets before each test, and `vmThreads` shares `process.env`
// between files, so a stub left by the last test would leak into the next file.
afterEach(() => {
  vi.unstubAllEnvs()
})
