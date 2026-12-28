import { CancelledError } from '@tanstack/query-core'
import { describe, expectTypeOf, it } from 'vitest'
import type { CancelOptions } from '@tanstack/query-core'

describe('retryer', () => {
  describe('CancelledError', () => {
    it('should be an Error with optional revert and silent flags', () => {
      const error = new CancelledError()

      expectTypeOf(error).toEqualTypeOf<CancelledError>()
      expectTypeOf(error).toExtend<Error>()
      expectTypeOf(error.revert).toEqualTypeOf<boolean | undefined>()
      expectTypeOf(error.silent).toEqualTypeOf<boolean | undefined>()
    })

    it('should only add revert and silent to the Error surface', () => {
      expectTypeOf<Exclude<keyof CancelledError, keyof Error>>().toEqualTypeOf<
        'revert' | 'silent'
      >()
    })

    it('should take optional cancel options', () => {
      expectTypeOf(CancelledError).toBeConstructibleWith()
      expectTypeOf(CancelledError).toBeConstructibleWith({ revert: true })
      expectTypeOf(CancelledError).toBeConstructibleWith({ silent: true })

      expectTypeOf<
        ConstructorParameters<typeof CancelledError>
      >().toEqualTypeOf<[options?: CancelOptions]>()
    })

    it('should reject an unknown cancel option', () => {
      // @ts-expect-error 'revertible' is not a cancel option
      new CancelledError({ revertible: true })

      expectTypeOf(
        new CancelledError({ revert: true, silent: true }),
      ).toEqualTypeOf<CancelledError>()
    })
  })

  describe('CancelOptions', () => {
    it('should have optional revert and silent booleans', () => {
      expectTypeOf<CancelOptions>().toEqualTypeOf<{
        revert?: boolean
        silent?: boolean
      }>()
    })
  })
})
