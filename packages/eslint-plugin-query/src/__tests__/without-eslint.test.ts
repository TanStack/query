import Module from 'node:module'
import { describe, expect, it, vi } from 'vitest'

type ResolveFilename = (request: string, ...rest: Array<unknown>) => string

describe('plugin without eslint', () => {
  it('loads every rule when eslint cannot be resolved', async () => {
    const moduleWithResolve = Module as unknown as {
      _resolveFilename: ResolveFilename
    }
    const resolveFilename = moduleWithResolve._resolveFilename
    vi.spyOn(moduleWithResolve, '_resolveFilename').mockImplementation(
      function (this: unknown, request, ...rest) {
        if (request === 'eslint') {
          throw Object.assign(new Error("Cannot find module 'eslint'"), {
            code: 'MODULE_NOT_FOUND',
          })
        }
        return resolveFilename.call(this, request, ...rest)
      },
    )

    const { plugin } = await import('../index')

    expect(Object.keys(plugin.rules)).toHaveLength(8)
  })
})
