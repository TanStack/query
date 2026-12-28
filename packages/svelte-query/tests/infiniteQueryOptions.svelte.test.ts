import { infiniteQueryOptions } from '@tanstack/svelte-query'
import { describe, expect, it } from 'vitest'
import type { CreateInfiniteQueryOptions } from '@tanstack/svelte-query'

describe('infiniteQueryOptions', () => {
  it('should return the object received as a parameter without any modification.', () => {
    const object: CreateInfiniteQueryOptions = {
      queryKey: ['key'],
      queryFn: () => Promise.resolve(5),
      getNextPageParam: () => null,
      initialPageParam: null,
    } as const

    expect(infiniteQueryOptions(object)).toBe(object)
  })
})
