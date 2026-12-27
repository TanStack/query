import { CancelledError, isCancelledError } from '@tanstack/query-core'
import { describe, expectTypeOf, it } from 'vitest'
import type { CancelOptions } from '@tanstack/query-core'

class CustomError extends Error {
  override name = 'CustomError' as const
}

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

  describe('isCancelledError', () => {
    it('should narrow an unknown value to a CancelledError', () => {
      const value: unknown = new CancelledError()

      if (isCancelledError(value)) {
        expectTypeOf(value).toEqualTypeOf<CancelledError>()
      } else {
        expectTypeOf(value).toEqualTypeOf<unknown>()
      }
    })

    it('should accept any value and return a type predicate', () => {
      expectTypeOf(isCancelledError).toEqualTypeOf<
        (value: any) => value is CancelledError
      >()
    })

    it('should narrow a union down to the CancelledError member', () => {
      const value = {} as CancelledError | CustomError

      if (isCancelledError(value)) {
        expectTypeOf(value).toEqualTypeOf<CancelledError>()
      } else {
        expectTypeOf(value).toEqualTypeOf<CustomError>()
      }
    })
  })
})
