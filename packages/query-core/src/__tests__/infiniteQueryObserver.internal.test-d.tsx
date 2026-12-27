import { describe, expectTypeOf, it } from 'vitest'
import type { InfiniteData, InfiniteQueryObserverOptions } from '..'
import type { QueryBehavior } from '../query'

class CustomError extends Error {
  override name = 'CustomError' as const
}

describe('infiniteQueryObserver', () => {
  describe('InfiniteQueryObserverOptions', () => {
    describe('behavior', () => {
      it('should be typed from the paged data it produces', () => {
        expectTypeOf<
          InfiniteQueryObserverOptions<
            { value: string },
            CustomError,
            InfiniteData<{ value: string }, number>,
            ReadonlyArray<unknown>,
            number
          >['behavior']
        >().toEqualTypeOf<
          | QueryBehavior<
              { value: string },
              CustomError,
              InfiniteData<{ value: string }, number>,
              ReadonlyArray<unknown>
            >
          | undefined
        >()
      })
    })
  })
})
