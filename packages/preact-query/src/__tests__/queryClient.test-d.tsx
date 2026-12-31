import { QueryClient, skipToken } from '@tanstack/preact-query'
import { describe, expectTypeOf, it } from 'vitest'

describe('setQueryDefaults', () => {
  it('should reject skipToken and infer data from a default query function', () => {
    const client = new QueryClient()
    // @ts-expect-error skipToken is only valid on individual queries
    client.setQueryDefaults(['key'], { queryFn: skipToken })
    client.setQueryDefaults(['key'], {
      queryFn: () => 1,
      throwOnError: true,
      select: (data) => {
        expectTypeOf(data).toEqualTypeOf<number>()
        return data
      },
    })
  })
})
