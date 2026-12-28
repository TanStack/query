import { afterEach, vi } from 'vitest'

vi.mock(import('vue'), async (importOriginal) => {
  const vue = await importOriginal()
  return {
    ...vue,
    inject: vi.fn(),
    onScopeDispose: vi.fn(),
    hasInjectionContext: vi.fn(() => true),
  }
})

// `unstubEnvs` only resets before each test, and `vmThreads` shares `process.env`
// between files, so a stub left by the last test would leak into the next file.
afterEach(() => {
  vi.unstubAllEnvs()
})
