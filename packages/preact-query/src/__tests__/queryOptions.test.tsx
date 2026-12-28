import { queryOptions } from '@tanstack/preact-query'
import { describe, expect, it } from 'vitest'
import type { UseQueryOptions } from '@tanstack/preact-query'

describe('queryOptions', () => {
  it('should return the object received as a parameter without any modification.', () => {
    const object: UseQueryOptions = {
      queryKey: ['key'],
      queryFn: () => Promise.resolve(5),
    } as const

    expect(queryOptions(object)).toBe(object)
  })
})
