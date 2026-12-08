import { signal } from '@angular/core'
import { select } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { describe, expectTypeOf, it } from 'vitest'
import {
  defaultQueryFn,
  injectQuery,
  queryOptions,
  skipToken,
  toResource,
} from '..'
import type { Resource, Signal } from '@angular/core'
import type {
  CreateQueryOptions,
  CreateQueryResult,
  OmitKeyof,
  QueryFunction,
} from '..'

describe('injectQuery', () => {
  it('should return the correct types', () => {
    const key = createKey()

    // The default query function should infer unknown data
    const noQueryFn = injectQuery(() => ({
      queryKey: key,
      queryFn: defaultQueryFn,
    }))
    expectTypeOf(noQueryFn.data()).toEqualTypeOf<unknown>()
    expectTypeOf(noQueryFn.error()).toEqualTypeOf<Error | null>()

    // it should infer the result type from the query function
    const fromQueryFn = injectQuery(() => ({
      queryKey: key,
      queryFn: () => 'test',
    }))
    expectTypeOf(fromQueryFn.data()).toEqualTypeOf<string | undefined>()
    expectTypeOf(fromQueryFn.error()).toEqualTypeOf<Error | null>()

    // it should be possible to specify the result type
    const withResult = injectQuery<string>(() => ({
      queryKey: key,
      queryFn: () => 'test',
    }))
    expectTypeOf(withResult.data()).toEqualTypeOf<string | undefined>()
    expectTypeOf(withResult.error()).toEqualTypeOf<Error | null>()

    // it should be possible to specify the error type
    const withError = injectQuery<string, { message: string }>(() => ({
      queryKey: key,
      queryFn: () => 'test',
    }))
    expectTypeOf(withError.data()).toEqualTypeOf<string | undefined>()
    expectTypeOf(withError.error()).toEqualTypeOf<{ message: string } | null>()

    // it should infer the result type from the configuration
    const withResultInfer = injectQuery(() => ({
      queryKey: key,
      queryFn: () => true,
    }))
    expectTypeOf(withResultInfer.data()).toEqualTypeOf<boolean | undefined>()
    expectTypeOf(withResultInfer.error()).toEqualTypeOf<Error | null>()

    // it should be possible to specify a union type as result type
    const unionTypeSync = injectQuery(() => ({
      queryKey: key,
      queryFn: () => (Math.random() > 0.5 ? ('a' as const) : ('b' as const)),
    }))
    expectTypeOf(unionTypeSync.data()).toEqualTypeOf<'a' | 'b' | undefined>()
    const unionTypeAsync = injectQuery<'a' | 'b'>(() => ({
      queryKey: key,
      queryFn: () => Promise.resolve(Math.random() > 0.5 ? 'a' : 'b'),
    }))
    expectTypeOf(unionTypeAsync.data()).toEqualTypeOf<'a' | 'b' | undefined>()

    // it should error when the query function result does not match with the specified type
    // @ts-expect-error
    injectQuery<number>(() => ({ queryKey: key, queryFn: () => 'test' }))

    // it should infer the result type from a generic query function
    function queryFn<T = string>(): Promise<T> {
      return Promise.resolve({} as T)
    }

    const fromGenericQueryFn = injectQuery(() => ({
      queryKey: key,
      queryFn: () => queryFn(),
    }))
    expectTypeOf(fromGenericQueryFn.data()).toEqualTypeOf<string | undefined>()
    expectTypeOf(fromGenericQueryFn.error()).toEqualTypeOf<Error | null>()

    // todo use query options?
    const fromGenericOptionsQueryFn = injectQuery(() => ({
      queryKey: key,
      queryFn: () => queryFn(),
    }))
    expectTypeOf(fromGenericOptionsQueryFn.data()).toEqualTypeOf<
      string | undefined
    >()
    expectTypeOf(
      fromGenericOptionsQueryFn.error(),
    ).toEqualTypeOf<Error | null>()

    type MyData = number
    type MyQueryKey = readonly ['my-data', number]

    const getMyDataArrayKey: QueryFunction<MyData, MyQueryKey> = ({
      queryKey: [, n],
    }) => {
      return n + 42
    }

    const fromMyDataArrayKeyQueryFn = injectQuery(() => ({
      queryKey: ['my-data', 100] as const,
      queryFn: getMyDataArrayKey,
    }))
    expectTypeOf(fromMyDataArrayKeyQueryFn.data()).toEqualTypeOf<
      number | undefined
    >()

    // it should handle query-functions that return Promise<any>
    const fromPromiseAnyQueryFn = injectQuery(() => ({
      queryKey: key,
      queryFn: () => fetch('return Promise<any>').then((resp) => resp.json()),
    }))
    expectTypeOf(fromPromiseAnyQueryFn.data()).toEqualTypeOf<any | undefined>()

    const getMyDataStringKey: QueryFunction<MyData, ['1']> = (context) => {
      expectTypeOf(context.queryKey).toEqualTypeOf<['1']>()
      return Number(context.queryKey[0]) + 42
    }

    const fromGetMyDataStringKeyQueryFn = injectQuery(() => ({
      queryKey: ['1'] as ['1'],
      queryFn: getMyDataStringKey,
    }))
    expectTypeOf(fromGetMyDataStringKeyQueryFn.data()).toEqualTypeOf<
      number | undefined
    >()

    // Wrapped queries
    const createWrappedQuery = <
      TQueryKey extends [string, Record<string, unknown>?],
      TQueryFnData,
      TError,
      TData = TQueryFnData,
    >(
      qk: TQueryKey,
      fetcher: (obj: TQueryKey[1], token: string) => Promise<TQueryFnData>,
      options?: OmitKeyof<
        CreateQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
        'queryKey' | 'queryFn' | 'initialData',
        'safely'
      >,
    ) =>
      injectQuery(() => ({
        queryKey: qk,
        queryFn: () => fetcher(qk[1], 'token'),
        ...options,
      }))
    const fromWrappedQuery = createWrappedQuery([''], () =>
      Promise.resolve('1'),
    )
    expectTypeOf(fromWrappedQuery.data()).toEqualTypeOf<string | undefined>()

    const createWrappedFuncStyleQuery = <
      TQueryKey extends [string, Record<string, unknown>?],
      TQueryFnData,
      TError,
      TData = TQueryFnData,
    >(
      qk: TQueryKey,
      fetcher: () => Promise<TQueryFnData>,
      options?: OmitKeyof<
        CreateQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
        'queryKey' | 'queryFn' | 'initialData',
        'safely'
      >,
    ) => injectQuery(() => ({ queryKey: qk, queryFn: fetcher, ...options }))
    const fromWrappedFuncStyleQuery = createWrappedFuncStyleQuery([''], () =>
      Promise.resolve(true),
    )
    expectTypeOf(fromWrappedFuncStyleQuery.data()).toEqualTypeOf<
      boolean | undefined
    >()
  })
})

describe('initialData', () => {
  describe('Config object overload', () => {
    it('should always define TData when initialData is provided as an object', () => {
      const query = injectQuery(() => ({
        queryKey: ['key'],
        queryFn: () => ({ wow: true }),
        initialData: { wow: true },
      }))
      const resource = toResource(query)

      expectTypeOf(query.data).toEqualTypeOf<Signal<{ wow: boolean }>>()
      expectTypeOf(resource.value).toEqualTypeOf<Signal<{ wow: boolean }>>()
    })

    it('should define TData when passed through queryOptions', () => {
      const options = () =>
        queryOptions({
          queryKey: ['key'],
          queryFn: () => {
            return {
              wow: true,
            }
          },
          initialData: {
            wow: true,
          },
        })
      const { data } = injectQuery(options)

      expectTypeOf(data).toEqualTypeOf<Signal<{ wow: boolean }>>()
    })

    it('should support selection function with select', () => {
      const options = injectQuery(() =>
        queryOptions({
          queryKey: ['key'],
          queryFn: () => '1',
          select: select((data) => {
            expectTypeOf(data).toEqualTypeOf<string>()
            return parseInt(data)
          }),
        }),
      )
      expectTypeOf(options.data).toEqualTypeOf<Signal<number | undefined>>()
    })

    it('should be possible to define a different TData than TQueryFnData using select with queryOptions spread into useQuery', () => {
      const options = queryOptions({
        queryKey: ['key'],
        queryFn: () => Promise.resolve(1),
      })

      const query = injectQuery(() =>
        queryOptions({
          ...options,
          select: select((data) => data > 1),
        }),
      )

      expectTypeOf(query.data).toEqualTypeOf<Signal<boolean | undefined>>()
    })

    it('should always define TData when initialData is provided as a function which ALWAYS returns the data', () => {
      const { data } = injectQuery(() => ({
        queryKey: ['key'],
        queryFn: () => {
          return {
            wow: true,
          }
        },
        initialData: () => ({
          wow: true,
        }),
      }))

      expectTypeOf(data).toEqualTypeOf<Signal<{ wow: boolean }>>()
    })

    it('should have undefined in the TData union when initialData is NOT provided', () => {
      const { data } = injectQuery(() => ({
        queryKey: ['key'],
        queryFn: () => {
          return {
            wow: true,
          }
        },
      }))

      expectTypeOf(data).toEqualTypeOf<Signal<{ wow: boolean } | undefined>>()
    })

    it('should have undefined in the TData union when initialData is provided as a function which can return undefined', () => {
      const { data } = injectQuery(() => ({
        queryKey: ['key'],
        queryFn: () => {
          return {
            wow: true,
          }
        },
        initialData: () => undefined as { wow: boolean } | undefined,
      }))

      expectTypeOf(data).toEqualTypeOf<Signal<{ wow: boolean } | undefined>>()
    })

    it('should narrow TData after an isSuccess check when initialData is provided as a function which can return undefined', () => {
      const query = injectQuery(() => ({
        queryKey: ['key'],
        queryFn: () => {
          return {
            wow: true,
          }
        },
        initialData: () => undefined as { wow: boolean } | undefined,
      }))

      if (query.isSuccess()) {
        expectTypeOf(query.data).toEqualTypeOf<Signal<{ wow: boolean }>>()
      }
    })

    it('should keep data defined after an isError check when initialData is provided', () => {
      const query = injectQuery(() => ({
        queryKey: ['key'],
        queryFn: () => Promise.resolve('Some data'),
        initialData: 'initial data',
      }))

      if (query.isError()) {
        expectTypeOf(query.data).toEqualTypeOf<Signal<string>>()
      }
    })

    it('should make an isPending branch impossible when initialData is provided', () => {
      const query = injectQuery(() => ({
        queryKey: ['key'],
        queryFn: () => Promise.resolve('Some data'),
        initialData: 'initial data',
      }))

      if (query.isPending()) {
        expectTypeOf(query).toEqualTypeOf<never>()
      }
    })
  })

  describe('structuralSharing', () => {
    it('should be able to use structuralSharing with unknown types', () => {
      // https://github.com/TanStack/query/issues/6525#issuecomment-1938411343
      injectQuery(() => ({
        queryKey: ['key'],
        queryFn: () => 5,
        structuralSharing: (oldData, newData) => {
          expectTypeOf(oldData).toBeUnknown()
          expectTypeOf(newData).toBeUnknown()
          return newData
        },
      }))
    })
  })

  it('should support reading data from a generic result type', () => {
    const readId = <T extends { id: number }>(query: CreateQueryResult<T>) =>
      query.data()?.id

    expectTypeOf(readId).toBeCallableWith(
      {} as CreateQueryResult<{ id: number }>,
    )
  })
})

describe('Discriminated union return type', () => {
  it('should expose status predicates as Angular signals', () => {
    const query = injectQuery(() => ({
      queryKey: ['key'],
      queryFn: () => sleep(0).then(() => 'Some data'),
    }))

    expectTypeOf(query.isSuccess).toExtend<Signal<boolean>>()
    expectTypeOf(query.isError).toExtend<Signal<boolean>>()
    expectTypeOf(query.isPending).toExtend<Signal<boolean>>()
  })

  it('should expose an Angular resource view', () => {
    const query = injectQuery(() => ({
      queryKey: ['key'],
      queryFn: () => sleep(0).then(() => 'Some data'),
    }))

    const resource = toResource(query)
    expectTypeOf(resource).toExtend<Resource<string | undefined>>()
    expectTypeOf(resource.reload).toBeCallableWith()

    // @ts-expect-error Resources are created explicitly with toResource.
    query.resource
  })

  it('should have possibly undefined data by default', () => {
    const query = injectQuery(() => ({
      queryKey: ['key'],
      queryFn: () => sleep(0).then(() => 'Some data'),
    }))

    expectTypeOf(query.data).toEqualTypeOf<Signal<string | undefined>>()
  })

  it('should have defined data when query is success', () => {
    const query = injectQuery(() => ({
      queryKey: ['key'],
      queryFn: () => sleep(0).then(() => 'Some data'),
    }))

    if (query.isSuccess()) {
      expectTypeOf(query.data).toEqualTypeOf<Signal<string>>()
      expectTypeOf(toResource(query).value).toEqualTypeOf<Signal<string>>()
    }
  })

  it('should have null error when query is success', () => {
    const query = injectQuery(() => ({
      queryKey: ['key'],
      queryFn: () => sleep(0).then(() => 'Some data'),
    }))

    if (query.isSuccess()) {
      expectTypeOf(query.error).toEqualTypeOf<Signal<null>>()
    }
  })

  it('should have undefined data when query is pending', () => {
    const query = injectQuery(() => ({
      queryKey: ['key'],
      queryFn: () => sleep(0).then(() => 'Some data'),
    }))

    if (query.isPending()) {
      expectTypeOf(query.data).toEqualTypeOf<Signal<undefined>>()
    }
  })

  it('should have defined error when query is error', () => {
    const query = injectQuery(() => ({
      queryKey: ['key'],
      queryFn: () => sleep(0).then(() => 'Some data'),
    }))

    if (query.isError()) {
      expectTypeOf(query.error).toEqualTypeOf<Signal<Error>>()
    }
  })
})

describe('injectQuery options', () => {
  it('should omit observer error reporting options', () => {
    expectTypeOf<CreateQueryOptions>().not.toHaveProperty('throwOnError')
  })
})

describe('skipToken', () => {
  it('should narrow data to string | undefined for a conditional skipToken inside a whole-options getter', () => {
    const postId = signal<number | undefined>(undefined)
    const query = injectQuery(() => ({
      queryKey: ['posts', postId()],
      queryFn:
        postId() != null
          ? () => Promise.resolve(`post ${postId()}`)
          : skipToken,
    }))

    expectTypeOf(query.data).toEqualTypeOf<Signal<string | undefined>>()
  })
})
