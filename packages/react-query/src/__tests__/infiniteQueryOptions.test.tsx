import { createKey } from '@tanstack/query-test-utils'
import { infiniteQueryOptions } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import type { UseInfiniteQueryOptions } from '@tanstack/react-query'

describe('infiniteQueryOptions', () => {
  it('should return the object received as a parameter without any modification.', () => {
    const object: UseInfiniteQueryOptions = {
      queryKey: createKey(),
      queryFn: () => Promise.resolve(5),
      getNextPageParam: () => null,
      initialPageParam: null,
    }

    expect(infiniteQueryOptions(object)).toBe(object)
  })
})
