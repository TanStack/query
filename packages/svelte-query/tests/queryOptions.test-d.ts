import { QueryClient, dataTagSymbol, skipToken } from '@tanstack/query-core'
import { createKey } from '@tanstack/query-test-utils'
import { createQueries, queryOptions } from '@tanstack/svelte-query'
import { assertType, describe, expectTypeOf, it } from 'vitest'
import type { InitialDataFunction } from '@tanstack/query-core'

// Regression test for exported queryOptions inference under declaration emit.
// TypeScript should be able to name the return type without expanding the
// internal data tag symbols into the consumer's .d.ts output.
export const exportedQueryOptions = queryOptions({
  queryKey: ['invalid'],
})

describe('queryOptions', () => {
  it('should not allow excess properties', () => {
    const key = createKey()
    assertType(
      queryOptions({
        queryKey: key,
        queryFn: () => Promise.resolve(5),
        // @ts-expect-error this is a good error, because stallTime does not exist!
        stallTime: 1000,
      }),
    )
  })

  it('should infer types for callbacks', () => {
    const key = createKey()
    queryOptions({
      queryKey: key,
      queryFn: () => Promise.resolve(5),
      staleTime: 1000,
      select: (data) => {
        expectTypeOf(data).toEqualTypeOf<number>()
      },
    })
  })

  it('should work when passed to query', async () => {
    const options = queryOptions({
      queryKey: ['key'],
      queryFn: () => Promise.resolve(5),
    })

    const data = await new QueryClient().query(options)
    expectTypeOf(data).toEqualTypeOf<number>()
  })

  it('should work when passed to query with select', async () => {
    const options = queryOptions({
      queryKey: ['key'],
      queryFn: () => Promise.resolve(5),
      select: (data) => data.toString(),
    })

    const data = await new QueryClient().query(options)
    expectTypeOf(data).toEqualTypeOf<string>()
  })

  it('should work when passed to query with enabled: false', async () => {
    const options = queryOptions({
      queryKey: ['key'],
      queryFn: () => Promise.resolve(5),
      enabled: false,
    })

    const data = await new QueryClient().query(options)
    expectTypeOf(data).toEqualTypeOf<number>()
  })

  it('should work when passed to query with skipToken', async () => {
    const options = queryOptions({
      queryKey: ['key'],
      queryFn: skipToken,
    })

    const data = await new QueryClient().query(options)
    expectTypeOf(data).toEqualTypeOf<unknown>()
  })

  it('should work when passed to fetchQuery', async () => {
    const key = createKey()
    const options = queryOptions({
      queryKey: key,
      queryFn: () => Promise.resolve(5),
    })

    // oxlint-disable-next-line eslint-js/no-restricted-syntax -- grandfathered direct test
    const data = await new QueryClient().fetchQuery(options)
    expectTypeOf(data).toEqualTypeOf<number>()
  })

  it('should work when passed to createQueries', () => {
    const key = createKey()
    const options = queryOptions({
      queryKey: key,
      queryFn: () => Promise.resolve(5),
    })

    const queries = createQueries(() => ({
      queries: [options],
    }))

    expectTypeOf(queries[0].data).toEqualTypeOf<number | undefined>()
  })

  it('should tag the queryKey with the result type of the QueryFn', () => {
    const key = createKey()
    const { queryKey: tagged } = queryOptions({
      queryKey: key,
      queryFn: () => Promise.resolve(5),
    })

    expectTypeOf(tagged[dataTagSymbol]).toEqualTypeOf<number>()
  })

  it('should tag the queryKey even if no promise is returned', () => {
    const key = createKey()
    const { queryKey: tagged } = queryOptions({
      queryKey: key,
      queryFn: () => 5,
    })

    expectTypeOf(tagged[dataTagSymbol]).toEqualTypeOf<number>()
  })

  it('should tag the queryKey with unknown if there is no queryFn', () => {
    const key = createKey()
    const { queryKey: tagged } = queryOptions({
      queryKey: key,
    })

    expectTypeOf(tagged[dataTagSymbol]).toEqualTypeOf<unknown>()
  })

  it('should tag the queryKey with the result type of the QueryFn if select is used', () => {
    const key = createKey()
    const { queryKey: tagged } = queryOptions({
      queryKey: key,
      queryFn: () => Promise.resolve(5),
      select: (data) => data.toString(),
    })

    expectTypeOf(tagged[dataTagSymbol]).toEqualTypeOf<number>()
  })

  it('should return the proper type when passed to getQueryData', () => {
    const key = createKey()
    const { queryKey: tagged } = queryOptions({
      queryKey: key,
      queryFn: () => Promise.resolve(5),
    })

    const queryClient = new QueryClient()
    const data = queryClient.getQueryData(tagged)
    expectTypeOf(data).toEqualTypeOf<number | undefined>()
  })

  it('should return the proper type when passed to getQueryState', () => {
    const key = createKey()
    const { queryKey: tagged } = queryOptions({
      queryKey: key,
      queryFn: () => Promise.resolve(5),
    })

    const queryClient = new QueryClient()
    const state = queryClient.getQueryState(tagged)
    expectTypeOf(state?.data).toEqualTypeOf<number | undefined>()
  })

  it('should properly type updaterFn when passed to setQueryData', () => {
    const key = createKey()
    const { queryKey: tagged } = queryOptions({
      queryKey: key,
      queryFn: () => Promise.resolve(5),
    })

    const queryClient = new QueryClient()
    const data = queryClient.setQueryData(tagged, (prev) => {
      expectTypeOf(prev).toEqualTypeOf<number | undefined>()
      return prev
    })
    expectTypeOf(data).toEqualTypeOf<number | undefined>()
  })

  it('should properly type value when passed to setQueryData', () => {
    const key = createKey()
    const { queryKey: tagged } = queryOptions({
      queryKey: key,
      queryFn: () => Promise.resolve(5),
    })

    const queryClient = new QueryClient()

    // @ts-expect-error value should be a number
    queryClient.setQueryData(tagged, '5')
    // @ts-expect-error value should be a number
    queryClient.setQueryData(tagged, () => '5')

    const data = queryClient.setQueryData(tagged, 5)
    expectTypeOf(data).toEqualTypeOf<number | undefined>()
  })

  it('should infer even if there is a conditional skipToken', () => {
    const key = createKey()
    const options = queryOptions({
      queryKey: key,
      queryFn: Math.random() > 0.5 ? skipToken : () => Promise.resolve(5),
    })

    const queryClient = new QueryClient()
    const data = queryClient.getQueryData(options.queryKey)
    expectTypeOf(data).toEqualTypeOf<number | undefined>()
  })

  it('should infer to unknown if we disable a query with just a skipToken', () => {
    const key = createKey()
    const options = queryOptions({
      queryKey: key,
      queryFn: skipToken,
    })

    const queryClient = new QueryClient()
    const data = queryClient.getQueryData(options.queryKey)
    expectTypeOf(data).toEqualTypeOf<unknown>()
    expectTypeOf(options.queryKey[dataTagSymbol]).toEqualTypeOf<unknown>()
  })

  it('should allow undefined response in initialData', () => {
    const key = createKey()
    const options = (id: string | null) =>
      queryOptions({
        queryKey: [...key, id],
        queryFn: () =>
          Promise.resolve({
            id: '1',
            title: 'Do Laundry',
          }),
        initialData: () =>
          !id
            ? undefined
            : {
                id,
                title: 'Initial Data',
              },
      })

    expectTypeOf(options(null).initialData).returns.toEqualTypeOf<
      { id: string; title: string } | undefined
    >()
  })

  it('should allow optional initialData object', () => {
    const options = queryOptions({
      queryKey: createKey(),
      queryFn: () => Promise.resolve('something string'),
      initialData: Math.random() > 0.5 ? 'initial string' : undefined,
    })

    expectTypeOf(options.initialData).toEqualTypeOf<
      InitialDataFunction<string> | string | undefined
    >()
  })
})
