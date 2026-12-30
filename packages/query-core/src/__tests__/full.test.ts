import { getQueryData, invalidateQueries, query } from '@tanstack/query-core'
import { QueryClient } from '@tanstack/query-core/full'
import { createKey } from '@tanstack/query-test-utils'
import { describe, expect, it, vi } from 'vitest'

describe('full client', () => {
  it('uses the same cache and defaults as the full client methods', async () => {
    const client = new QueryClient()
    const queryKey = createKey()
    client.setQueryDefaults(queryKey, { staleTime: Infinity })
    const queryFn = vi.fn<() => string>(() => 'fresh')

    client.setQueryData(queryKey, 'cached')
    await expect(query(client, { queryKey, queryFn })).resolves.toBe('cached')
    expect(queryFn).not.toHaveBeenCalled()

    await invalidateQueries(client, { queryKey })
    expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true)
    await expect(client.query({ queryKey, queryFn })).resolves.toBe('fresh')
    expect(getQueryData(client, queryKey)).toBe('fresh')
  })
})
