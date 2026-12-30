import {
  QueryClient,
  getQueryData,
  infiniteQuery,
  invalidateQueries,
  query,
  queryOptions,
  setQueryData,
  useQueryClient,
} from '@tanstack/preact-query'
import {
  QueryClientProvider as FullProvider,
  QueryClient as FullQueryClient,
  useQueryClient as useFullQueryClient,
  useMutation,
  useQuery,
} from '@tanstack/preact-query/full'
import { describe, expectTypeOf, it } from 'vitest'

describe('full client', () => {
  it('accepts a full client anywhere a minimal client is expected', () => {
    const full = new FullQueryClient({
      defaultOptions: { queries: { throwOnError: true } },
    })
    expectTypeOf(useQueryClient(full)).toEqualTypeOf<QueryClient>()
    expectTypeOf(useFullQueryClient()).toEqualTypeOf<FullQueryClient>()
    expectTypeOf(useQueryClient()).not.toHaveProperty('invalidateQueries')
    expectTypeOf(invalidateQueries(full)).toEqualTypeOf<Promise<void>>()

    const client = new QueryClient()
    // @ts-expect-error the full hook requires a client with methods
    useFullQueryClient(client)
    // @ts-expect-error the full provider requires a client with methods
    FullProvider({ client })
  })

  it('preserves tagged keys and inferred results with either API', () => {
    const client = new FullQueryClient()
    const options = queryOptions({ queryKey: ['count'], queryFn: () => 1 })
    expectTypeOf(query(client, options)).toEqualTypeOf<Promise<number>>()
    expectTypeOf(client.query(options)).toEqualTypeOf<Promise<number>>()
    expectTypeOf(getQueryData(client, options.queryKey)).toEqualTypeOf<
      number | undefined
    >()
    setQueryData(client, options.queryKey, (old) => (old ?? 0) + 1)
    // @ts-expect-error the key is tagged with number
    setQueryData(client, options.queryKey, 'wrong')
    const pages = infiniteQuery(client, {
      queryKey: ['pages'],
      queryFn: ({ pageParam }) => pageParam,
      initialPageParam: 0,
      getNextPageParam: (lastPage) => lastPage + 1,
    })
    expectTypeOf<Awaited<typeof pages>['pages']>().toEqualTypeOf<
      Array<number>
    >()
    expectTypeOf<Awaited<typeof pages>['pageParams']>().toEqualTypeOf<
      Array<number>
    >()
  })

  it('exposes only the minimal client in callbacks even with full imports', () => {
    useQuery({
      queryKey: ['count'],
      queryFn: ({ client }) => {
        expectTypeOf(client).not.toHaveProperty('setQueryData')
        return 1
      },
    })
    useMutation({
      mutationFn: (_, { client }) => {
        expectTypeOf(client).not.toHaveProperty('invalidateQueries')
        return Promise.resolve(1)
      },
      onSuccess: (_, _variables, _result, { client }) => {
        expectTypeOf(client).not.toHaveProperty('invalidateQueries')
        return invalidateQueries(client)
      },
    })
  })
})
