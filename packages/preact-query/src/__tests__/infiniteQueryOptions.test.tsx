import { infiniteQueryOptions } from '@tanstack/preact-query'
import { createKey } from '@tanstack/query-test-utils'
import { describe, expect, it } from 'vitest'
import type { UseInfiniteQueryOptions } from '@tanstack/preact-query'

describe('infiniteQueryOptions', () => {
  it('should return the object received as a parameter without any modification.', () => {
    const key = createKey()
    const object: UseInfiniteQueryOptions = {
      queryKey: key,
      queryFn: () => Promise.resolve(5),
      getNextPageParam: () => null,
      initialPageParam: null,
    }

    expect(infiniteQueryOptions(object)).toBe(object)
  })
})
