import {
  Mutation,
  QueryClient,
  clear,
  dehydrate,
  setQueryData,
} from '@tanstack/query-core'
import { removeOldestQuery } from '@tanstack/query-persist-client-core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PersistedClient } from '@tanstack/query-persist-client-core'

type PersistedQuery = PersistedClient['clientState']['queries'][number]

describe('removeOldestQuery', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient()
  })

  afterEach(() => {
    clear(queryClient)
  })

  function createQuery(
    queryHash: string,
    dataUpdatedAt: number,
  ): PersistedQuery {
    setQueryData(queryClient, [queryHash], 'data')
    const query = dehydrate(queryClient).queries.find(
      (dehydratedQuery) => dehydratedQuery.queryHash === `["${queryHash}"]`,
    )!
    return { ...query, state: { ...query.state, dataUpdatedAt } }
  }

  function createPersistedClient(
    queries: Array<PersistedQuery>,
    mutations: PersistedClient['clientState']['mutations'] = [],
  ): PersistedClient {
    return {
      timestamp: 0,
      buster: '',
      clientState: { queries, mutations },
    }
  }

  it('should remove the query with the oldest dataUpdatedAt', () => {
    const persistedClient = createPersistedClient([
      createQuery('a', 30),
      createQuery('b', 10),
      createQuery('c', 20),
    ])

    const result = removeOldestQuery({
      persistedClient,
      error: new Error('full'),
      errorCount: 1,
    })
    expect(
      result?.clientState.queries.map((query) => query.queryKey),
    ).toStrictEqual([['a'], ['c']])
  })

  it('should remove only a single query when multiple share the oldest dataUpdatedAt', () => {
    const persistedClient = createPersistedClient([
      createQuery('a', 10),
      createQuery('b', 10),
    ])

    const result = removeOldestQuery({
      persistedClient,
      error: new Error('full'),
      errorCount: 1,
    })
    expect(
      result?.clientState.queries.map((query) => query.queryKey),
    ).toStrictEqual([['b']])
  })

  it('should return undefined when there are no queries to remove', () => {
    const persistedClient = createPersistedClient([])

    const result = removeOldestQuery({
      persistedClient,
      error: new Error('full'),
      errorCount: 1,
    })
    expect(result).toBeUndefined()
  })

  it('should preserve mutations when removing the oldest query', () => {
    Mutation.build(queryClient, {
      mutationFn: () => Promise.resolve('data'),
    })
    const { mutations } = dehydrate(queryClient, {
      shouldDehydrateMutation: () => true,
    })

    const persistedClient = createPersistedClient(
      [createQuery('a', 10)],
      mutations,
    )

    const result = removeOldestQuery({
      persistedClient,
      error: new Error('full'),
      errorCount: 1,
    })
    expect(result?.clientState.queries).toStrictEqual([])
    expect(result?.clientState.mutations).toStrictEqual(mutations)
  })
})
