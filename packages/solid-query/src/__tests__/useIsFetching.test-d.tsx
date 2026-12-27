import { useIsFetching } from '@tanstack/solid-query'
import { describe, expectTypeOf, it } from 'vitest'

describe('useIsFetching', () => {
  it('should accept filters without fetchStatus', () => {
    expectTypeOf(useIsFetching()()).toEqualTypeOf<number>()
    expectTypeOf(
      useIsFetching(() => ({ queryKey: ['key'], exact: true }))(),
    ).toEqualTypeOf<number>()
  })

  it('should reject a fetchStatus filter', () => {
    expectTypeOf(
      // @ts-expect-error useIsFetching always filters by fetchStatus: 'fetching'
      useIsFetching(() => ({ fetchStatus: 'paused' }))(),
    ).toEqualTypeOf<number>()
  })
})
