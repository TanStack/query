import { createKey } from '@tanstack/query-test-utils'
import { queryOptions } from '@tanstack/vue-query'
import { describe, expect, it } from 'vitest'
import type { QueryOptions } from '@tanstack/vue-query'

describe('queryOptions', () => {
  it('should return the object received as a parameter without any modification.', () => {
    const object: QueryOptions = {
      queryKey: createKey(),
      queryFn: () => Promise.resolve(5),
    } as const

    const options = queryOptions(object)
    expect(options).toBe(object)
  })
})
