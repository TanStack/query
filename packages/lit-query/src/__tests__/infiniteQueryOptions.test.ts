import { infiniteQueryOptions } from '@tanstack/lit-query'
import { createKey } from '@tanstack/query-test-utils'
import { describe, expect, it } from 'vitest'
import type { CreateInfiniteQueryOptions } from '@tanstack/lit-query'

describe('infiniteQueryOptions', () => {
  it('should return the object received as a parameter without any modification.', () => {
    const object: CreateInfiniteQueryOptions = {
      queryKey: createKey(),
      queryFn: () => Promise.resolve(5),
      getNextPageParam: () => null,
      initialPageParam: null,
    }

    expect(infiniteQueryOptions(object)).toBe(object)
  })
})
