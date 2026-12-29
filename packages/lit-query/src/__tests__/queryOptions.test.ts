import { queryOptions } from '@tanstack/lit-query'
import { describe, expect, it } from 'vitest'
import type { CreateQueryOptions } from '@tanstack/lit-query'

describe('queryOptions', () => {
  it('should return the object received as a parameter without any modification.', () => {
    const object: CreateQueryOptions = {
      queryKey: ['key'],
      queryFn: () => Promise.resolve(5),
    } as const

    expect(queryOptions(object)).toBe(object)
  })
})
