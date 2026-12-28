import { environmentManager } from '@tanstack/query-core'
import { describe, expectTypeOf, it } from 'vitest'

describe('environmentManager', () => {
  describe('environmentManager', () => {
    it('should expose exactly isServer and setIsServer', () => {
      expectTypeOf<keyof typeof environmentManager>().toEqualTypeOf<
        'isServer' | 'setIsServer'
      >()
    })

    it('should expose isServer as the standalone check', () => {
      expectTypeOf(environmentManager.isServer).toEqualTypeOf<() => boolean>()
    })
  })
})
