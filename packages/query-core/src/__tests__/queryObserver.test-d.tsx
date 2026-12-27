import { QueryClient, QueryObserver } from '@tanstack/query-core'
import { createKey } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expectTypeOf, it } from 'vitest'
import type {
  DefaultError,
  DefinedQueryObserverResult,
  InfiniteQueryObserverResult,
  InitialDataFunction,
  PlaceholderDataFunction,
  Query,
  QueryMeta,
  QueryObserverBaseResult,
  QueryObserverLoadingErrorResult,
  QueryObserverLoadingResult,
  QueryObserverOptions,
  QueryObserverPendingResult,
  QueryObserverPlaceholderResult,
  QueryObserverRefetchErrorResult,
  QueryObserverResult,
  QueryObserverSuccessResult,
  QueryPersister,
  QueryStatus,
  RefetchOptions,
} from '@tanstack/query-core'

class CustomError extends Error {
  override name = 'CustomError' as const
}

describe('queryObserver', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient()
    queryClient.mount()
  })

  afterEach(() => {
    queryClient.clear()
  })

  describe('QueryObserverOptions', () => {
    it('should keep every option writable', () => {
      type Options = QueryObserverOptions<
        { value: string },
        CustomError,
        { value: string },
        { value: string },
        ReadonlyArray<unknown>
      >

      expectTypeOf<Options>().toEqualTypeOf<{
        -readonly [K in keyof Options]: Options[K]
      }>()
    })

    it('should derive its remaining type parameters from the data type', () => {
      expectTypeOf<
        QueryObserverOptions<{ value: string }>['select']
      >().toEqualTypeOf<
        ((data: { value: string }) => { value: string }) | undefined
      >()
    })

    describe('queryKey', () => {
      it('should only accept an array', () => {
        const observer = new QueryObserver(queryClient, {
          // @ts-expect-error a query key must be an array
          queryKey: 'not-an-array',
          queryFn: () => Promise.resolve('data'),
        })

        expectTypeOf(observer.getCurrentQuery().queryKey).toEqualTypeOf<
          ReadonlyArray<unknown>
        >()
      })

      it('should be required', () => {
        // @ts-expect-error queryKey is required
        new QueryObserver(queryClient, {
          queryFn: () => Promise.resolve('data'),
        })

        expectTypeOf(
          new QueryObserver(queryClient, { queryKey: createKey() }),
        ).toBeObject()
      })
    })

    describe('queryFn', () => {
      it('should type the context given to the queryFn', () => {
        const key = ['a', 1] as const

        new QueryObserver(queryClient, {
          queryKey: key,
          queryFn: (context) => {
            expectTypeOf(context.queryKey).toEqualTypeOf<readonly ['a', 1]>()
            expectTypeOf(context.signal).toEqualTypeOf<AbortSignal>()
            expectTypeOf(context.client).toEqualTypeOf<QueryClient>()
            expectTypeOf(context.meta).toEqualTypeOf<QueryMeta | undefined>()
            return Promise.resolve('data')
          },
        })
      })
    })

    describe('enabled', () => {
      it('should type the query given to an enabled callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          enabled: (query) => {
            expectTypeOf(query.state.data).toEqualTypeOf<
              { value: string } | undefined
            >()
            return true
          },
        })
      })

      it('should only accept a boolean from an enabled callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          // @ts-expect-error an enabled callback must return a boolean
          enabled: () => 'yes',
        })

        expectTypeOf<
          Extract<QueryObserverOptions['enabled'], (...args: Array<any>) => any>
        >().returns.toEqualTypeOf<boolean>()
        expectTypeOf<
          Exclude<QueryObserverOptions['enabled'], (...args: Array<any>) => any>
        >().toEqualTypeOf<boolean | undefined>()
      })
    })

    describe('staleTime', () => {
      it('should type the query given to a staleTime callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          staleTime: (query) => {
            expectTypeOf(query.state.data).toEqualTypeOf<
              { value: string } | undefined
            >()
            return 0
          },
        })
      })

      it('should only accept a StaleTime from a staleTime callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          // @ts-expect-error a staleTime callback must return a StaleTime
          staleTime: () => 'soon',
        })

        expectTypeOf<
          Extract<
            QueryObserverOptions['staleTime'],
            (...args: Array<any>) => any
          >
        >().returns.toEqualTypeOf<number | 'static'>()
      })
    })

    describe('refetchInterval', () => {
      it('should type the query given to a refetchInterval callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          refetchInterval: (query) => {
            expectTypeOf(query.state.data).toEqualTypeOf<
              { value: string } | undefined
            >()
            return false
          },
        })
      })

      it('should only accept a number, false or undefined from a refetchInterval callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error a refetchInterval callback must return a number, false or undefined
          refetchInterval: () => 'often',
        })

        expectTypeOf<
          Extract<
            QueryObserverOptions['refetchInterval'],
            (...args: Array<any>) => any
          >
        >().returns.toEqualTypeOf<number | false | undefined>()
        expectTypeOf<
          Exclude<
            QueryObserverOptions['refetchInterval'],
            (...args: Array<any>) => any
          >
        >().toEqualTypeOf<number | false | undefined>()
      })
    })

    describe('refetchOnWindowFocus', () => {
      it('should type the query given to a refetchOnWindowFocus callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          refetchOnWindowFocus: (query) => {
            expectTypeOf(query.state.data).toEqualTypeOf<
              { value: string } | undefined
            >()
            return true
          },
        })
      })

      it('should only accept a boolean or the always literal from a refetchOnWindowFocus callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error the callback must return a boolean or the always literal
          refetchOnWindowFocus: () => 'sometimes',
        })

        expectTypeOf<
          Extract<
            QueryObserverOptions['refetchOnWindowFocus'],
            (...args: Array<any>) => any
          >
        >().returns.toEqualTypeOf<boolean | 'always'>()
        expectTypeOf<
          Exclude<
            QueryObserverOptions['refetchOnWindowFocus'],
            (...args: Array<any>) => any
          >
        >().toEqualTypeOf<boolean | 'always' | undefined>()
      })
    })

    describe('refetchOnReconnect', () => {
      it('should type the query given to a refetchOnReconnect callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          refetchOnReconnect: (query) => {
            expectTypeOf(query.state.data).toEqualTypeOf<
              { value: string } | undefined
            >()
            return true
          },
        })
      })

      it('should only accept a boolean or the always literal from a refetchOnReconnect callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error the callback must return a boolean or the always literal
          refetchOnReconnect: () => 'sometimes',
        })

        expectTypeOf<
          Extract<
            QueryObserverOptions['refetchOnReconnect'],
            (...args: Array<any>) => any
          >
        >().returns.toEqualTypeOf<boolean | 'always'>()
        expectTypeOf<
          Exclude<
            QueryObserverOptions['refetchOnReconnect'],
            (...args: Array<any>) => any
          >
        >().toEqualTypeOf<boolean | 'always' | undefined>()
      })
    })

    describe('refetchOnMount', () => {
      it('should type the query given to a refetchOnMount callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          refetchOnMount: (query) => {
            expectTypeOf(query.state.data).toEqualTypeOf<
              { value: string } | undefined
            >()
            return true
          },
        })
      })

      it('should only accept a boolean or the always literal from a refetchOnMount callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error the callback must return a boolean or the always literal
          refetchOnMount: () => 'sometimes',
        })

        expectTypeOf<
          Extract<
            QueryObserverOptions['refetchOnMount'],
            (...args: Array<any>) => any
          >
        >().returns.toEqualTypeOf<boolean | 'always'>()
        expectTypeOf<
          Exclude<
            QueryObserverOptions['refetchOnMount'],
            (...args: Array<any>) => any
          >
        >().toEqualTypeOf<boolean | 'always' | undefined>()
      })
    })

    describe('retryOnMount', () => {
      it('should type the query given to a retryOnMount callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          retryOnMount: (query) => {
            expectTypeOf(query.state.data).toEqualTypeOf<
              { value: string } | undefined
            >()
            return true
          },
        })
      })
    })

    describe('throwOnError', () => {
      it('should type the error given to a throwOnError callback', () => {
        new QueryObserver<{ value: string }, CustomError>(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          throwOnError: (error, query) => {
            expectTypeOf(error).toEqualTypeOf<CustomError>()
            expectTypeOf(query.state.data).toEqualTypeOf<
              { value: string } | undefined
            >()
            return false
          },
        })
      })

      it('should only accept a boolean from a throwOnError callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error the callback must return a boolean
          throwOnError: () => 'yes',
        })

        expectTypeOf<
          Extract<
            QueryObserverOptions['throwOnError'],
            (...args: Array<any>) => any
          >
        >().returns.toEqualTypeOf<boolean>()
        expectTypeOf<
          Exclude<
            QueryObserverOptions['throwOnError'],
            (...args: Array<any>) => any
          >
        >().toEqualTypeOf<boolean | undefined>()
      })
    })

    describe('retry', () => {
      it('should type the error given to a retry callback', () => {
        new QueryObserver<boolean, CustomError>(queryClient, {
          queryKey: createKey(),
          retry: (failureCount, error) => {
            expectTypeOf(failureCount).toEqualTypeOf<number>()
            expectTypeOf(error).toEqualTypeOf<CustomError>()
            return false
          },
        })
      })

      it('should only accept a boolean from a retry callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error the callback must return a boolean
          retry: () => 'maybe',
        })

        expectTypeOf<
          Extract<QueryObserverOptions['retry'], (...args: Array<any>) => any>
        >().returns.toEqualTypeOf<boolean>()
      })
    })

    describe('retryDelay', () => {
      it('should type the error given to a retryDelay callback', () => {
        new QueryObserver<boolean, CustomError>(queryClient, {
          queryKey: createKey(),
          retryDelay: (failureCount, error) => {
            expectTypeOf(failureCount).toEqualTypeOf<number>()
            expectTypeOf(error).toEqualTypeOf<CustomError>()
            return 0
          },
        })
      })

      it('should only accept a number from a retryDelay callback', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error the callback must return a number
          retryDelay: () => 'soon',
        })

        expectTypeOf<
          Extract<
            QueryObserverOptions['retryDelay'],
            (...args: Array<any>) => any
          >
        >().returns.toEqualTypeOf<number>()
      })
    })

    describe('queryKeyHashFn', () => {
      it('should type the queryKey given to a queryKeyHashFn', () => {
        const key = ['a', 1] as const

        new QueryObserver(queryClient, {
          queryKey: key,
          queryFn: () => Promise.resolve('data'),
          queryKeyHashFn: (queryKeyToHash) => {
            expectTypeOf(queryKeyToHash).toEqualTypeOf<readonly ['a', 1]>()
            return 'hash'
          },
        })
      })

      it('should only accept a string from a queryKeyHashFn', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error the callback must return a string
          queryKeyHashFn: () => 42,
        })

        expectTypeOf<
          Extract<
            QueryObserverOptions['queryKeyHashFn'],
            (...args: Array<any>) => any
          >
        >().returns.toEqualTypeOf<string>()
      })
    })

    describe('structuralSharing', () => {
      it('should type a structuralSharing callback as unknown', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          structuralSharing: (oldData, newData) => {
            expectTypeOf(oldData).toEqualTypeOf<unknown>()
            expectTypeOf(newData).toEqualTypeOf<unknown>()
            return newData
          },
        })
      })

      it('should only accept unknown from a structuralSharing callback', () => {
        expectTypeOf<
          Extract<
            QueryObserverOptions['structuralSharing'],
            (...args: Array<any>) => any
          >
        >().returns.toEqualTypeOf<unknown>()
        expectTypeOf<
          Exclude<
            QueryObserverOptions['structuralSharing'],
            (...args: Array<any>) => any
          >
        >().toEqualTypeOf<boolean | undefined>()
      })
    })

    describe('select', () => {
      it('should type the result data as what select returns', () => {
        const observer = new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ count: 1 }),
          select: (data) => data.count,
        })

        expectTypeOf(observer.getCurrentResult().data).toEqualTypeOf<
          number | undefined
        >()
      })

      it('should infer the selected type in the subscribe callback', () => {
        const observer = new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => ({ count: 1 }),
          select: (data) => ({ myCount: data.count }),
        })

        observer.subscribe((result) => {
          expectTypeOf(result).toEqualTypeOf<
            QueryObserverResult<{ myCount: number }>
          >()
        })
      })

      it('should infer the selected type from the refetch result', async () => {
        const observer = new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => ({ count: 1 }),
          select: (data) => ({ myCount: data.count }),
        })

        const observerResult = await observer.refetch()

        expectTypeOf(observerResult.data).toEqualTypeOf<
          { myCount: number } | undefined
        >()
      })

      it('should keep the query data type on the options that precede it', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ count: 1 }),
          select: (data) => data.count,
          placeholderData: (previousData) => {
            expectTypeOf(previousData).toEqualTypeOf<
              { count: number } | undefined
            >()
            return { count: 0 }
          },
          enabled: (query) => {
            expectTypeOf(query.state.data).toEqualTypeOf<
              { count: number } | undefined
            >()
            return true
          },
        })

        expectTypeOf<
          QueryObserverOptions<
            { count: number },
            DefaultError,
            number,
            { count: number }
          >['placeholderData']
        >()
          .extract<(...args: Array<any>) => any>()
          .parameter(0)
          .toEqualTypeOf<{ count: number } | undefined>()
      })
    })

    describe('initialData', () => {
      it('should type an initialData function from the data type', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          initialData: () => {
            expectTypeOf<
              QueryObserverOptions<{ value: string }>['initialData']
            >()
              .extract<InitialDataFunction<any>>()
              .returns.toEqualTypeOf<{ value: string } | undefined>()

            return { value: 'data' }
          },
        })
      })
    })

    describe('initialDataUpdatedAt', () => {
      it('should accept a function for initialDataUpdatedAt', () => {
        expectTypeOf<
          QueryObserverOptions['initialDataUpdatedAt']
        >().toEqualTypeOf<number | (() => number | undefined) | undefined>()
      })
    })

    describe('placeholderData', () => {
      it('should return the query data type or undefined', () => {
        expectTypeOf<
          PlaceholderDataFunction<{ value: string }>
        >().returns.toEqualTypeOf<{ value: string } | undefined>()
      })

      it('should accept the query data directly, not only a function', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          placeholderData: { value: 'placeholder' },
        })

        expectTypeOf<
          Exclude<
            QueryObserverOptions<{ value: string }>['placeholderData'],
            (...args: Array<any>) => any
          >
        >().toEqualTypeOf<{ value: string } | undefined>()
      })

      it('should type the queryKey of the previousQuery it is given', () => {
        const testQueryKey = ['SomeQuery', 42, { foo: 'bar' }] as const

        new QueryObserver(queryClient, {
          queryKey: testQueryKey,
          placeholderData: (_, previousQuery) => {
            if (previousQuery) {
              expectTypeOf(previousQuery.queryKey).toEqualTypeOf<
                typeof testQueryKey
              >()
            }
          },
        })
      })

      it('should type the error of the previousQuery it is given', () => {
        new QueryObserver<boolean, CustomError>(queryClient, {
          queryKey: createKey(),
          placeholderData: (_, previousQuery) => {
            if (previousQuery) {
              expectTypeOf(
                previousQuery.state.error,
              ).toEqualTypeOf<CustomError | null>()
            }
            return undefined
          },
        })
      })

      it('should type previousData as the query data', () => {
        const queryData = { foo: 'bar' } as const

        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => queryData,
          select: (data) => data.foo,
          placeholderData: (previousData) => {
            expectTypeOf(previousData).toEqualTypeOf<
              typeof queryData | undefined
            >()
            return undefined
          },
        })
      })
    })

    describe('gcTime', () => {
      it('should reject a non-number gcTime', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error gcTime must be a number
          gcTime: 'nope',
        })

        expectTypeOf<QueryObserverOptions['gcTime']>().toEqualTypeOf<
          number | undefined
        >()
      })
    })

    describe('queryHash', () => {
      it('should reject a non-string queryHash', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error queryHash must be a string
          queryHash: 42,
        })

        expectTypeOf<QueryObserverOptions['queryHash']>().toEqualTypeOf<
          string | undefined
        >()
      })
    })

    describe('networkMode', () => {
      it('should type networkMode as the network mode union', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve('data'),
          // @ts-expect-error networkMode must be one of the NetworkMode values
          networkMode: 'nope',
        })

        expectTypeOf<QueryObserverOptions['networkMode']>().toEqualTypeOf<
          'online' | 'always' | 'offlineFirst' | undefined
        >()
      })
    })

    describe('suspense', () => {
      it('should type suspense as a boolean', () => {
        expectTypeOf<QueryObserverOptions['suspense']>().toEqualTypeOf<
          boolean | undefined
        >()
      })
    })

    describe('refetchIntervalInBackground', () => {
      it('should type refetchIntervalInBackground as a boolean', () => {
        expectTypeOf<
          QueryObserverOptions['refetchIntervalInBackground']
        >().toEqualTypeOf<boolean | undefined>()
      })
    })

    describe('meta', () => {
      it('should type meta as its named type', () => {
        expectTypeOf<QueryObserverOptions['meta']>().toEqualTypeOf<
          Record<string, unknown> | undefined
        >()
      })
    })

    describe('notifyOnChangeProps', () => {
      it('should type notifyOnChangeProps as its named type', () => {
        expectTypeOf<
          QueryObserverOptions['notifyOnChangeProps']
        >().toEqualTypeOf<
          | Array<keyof InfiniteQueryObserverResult>
          | 'all'
          | undefined
          | (() => Array<keyof InfiniteQueryObserverResult> | 'all' | undefined)
        >()
      })
    })

    describe('persister', () => {
      it('should type persister from the queryFn data', () => {
        new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
          persister: (persistedQueryFn, _context, query) => {
            expectTypeOf(persistedQueryFn).returns.toEqualTypeOf<
              { value: string } | Promise<{ value: string }>
            >()
            expectTypeOf(query).toEqualTypeOf<Query>()

            return { value: 'data' }
          },
        })

        expectTypeOf<
          NonNullable<QueryObserverOptions<{ value: string }>['persister']>
        >().returns.toEqualTypeOf<
          { value: string } | Promise<{ value: string }>
        >()
      })

      it('should differ from the persister of a paged query', () => {
        expectTypeOf<
          QueryPersister<{ value: string }, ReadonlyArray<unknown>, never>
        >().not.toEqualTypeOf<
          QueryPersister<{ value: string }, ReadonlyArray<unknown>, number>
        >()
      })
    })
  })

  describe('QueryObserverResult', () => {
    describe('QueryObserverBaseResult', () => {
      it('should keep every property writable', () => {
        type Base = QueryObserverBaseResult<{ value: string }, CustomError>

        expectTypeOf<Base>().toEqualTypeOf<{
          -readonly [K in keyof Base]: Base[K]
        }>()
      })

      it('should keep every property of each result branch writable', () => {
        type Writable<T> = { -readonly [K in keyof T]: T[K] }
        type Branch<TFilter> = Extract<
          QueryObserverResult<{ value: string }, CustomError>,
          TFilter
        >

        expectTypeOf<
          Branch<{ status: 'pending'; isLoading: boolean }>
        >().toEqualTypeOf<
          Writable<Branch<{ status: 'pending'; isLoading: boolean }>>
        >()
        expectTypeOf<Branch<{ isLoading: true }>>().toEqualTypeOf<
          Writable<Branch<{ isLoading: true }>>
        >()
        expectTypeOf<Branch<{ isSuccess: true }>>().toEqualTypeOf<
          Writable<Branch<{ isSuccess: true }>>
        >()
        expectTypeOf<Branch<{ isLoadingError: true }>>().toEqualTypeOf<
          Writable<Branch<{ isLoadingError: true }>>
        >()
        expectTypeOf<Branch<{ isRefetchError: true }>>().toEqualTypeOf<
          Writable<Branch<{ isRefetchError: true }>>
        >()
        expectTypeOf<Branch<{ isPlaceholderData: true }>>().toEqualTypeOf<
          Writable<Branch<{ isPlaceholderData: true }>>
        >()
      })

      it('should always declare data and refetch', () => {
        type Base = QueryObserverBaseResult<{ value: string }, CustomError>
        type OptionalKeys = {
          [K in keyof Base]-?: {} extends Pick<Base, K> ? K : never
        }[keyof Base]

        expectTypeOf<
          'data' extends OptionalKeys ? true : false
        >().toEqualTypeOf<false>()
        expectTypeOf<
          'refetch' extends OptionalKeys ? true : false
        >().toEqualTypeOf<false>()
      })

      describe('dataUpdatedAt', () => {
        it('should be typed as a number', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.dataUpdatedAt).toEqualTypeOf<number>()
        })
      })

      describe('errorUpdatedAt', () => {
        it('should be typed as a number', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.errorUpdatedAt).toEqualTypeOf<number>()
        })
      })

      describe('failureCount', () => {
        it('should be typed as a number', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.failureCount).toEqualTypeOf<number>()
        })
      })

      describe('errorUpdateCount', () => {
        it('should be typed as a number', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.errorUpdateCount).toEqualTypeOf<number>()
        })
      })

      describe('isFetching', () => {
        it('should be typed as a boolean', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.isFetching).toEqualTypeOf<boolean>()
        })
      })

      describe('isRefetching', () => {
        it('should be typed as a boolean', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.isRefetching).toEqualTypeOf<boolean>()
        })
      })

      describe('isPaused', () => {
        it('should be typed as a boolean', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.isPaused).toEqualTypeOf<boolean>()
        })
      })

      describe('isStale', () => {
        it('should be typed as a boolean', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.isStale).toEqualTypeOf<boolean>()
        })
      })

      describe('isEnabled', () => {
        it('should be typed as a boolean', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.isEnabled).toEqualTypeOf<boolean>()
        })
      })

      describe('isFetched', () => {
        it('should be typed as a boolean', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.isFetched).toEqualTypeOf<boolean>()
        })
      })

      describe('isFetchedAfterMount', () => {
        it('should be typed as a boolean', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.isFetchedAfterMount).toEqualTypeOf<boolean>()
        })
      })

      describe('isInitialLoading', () => {
        it('should be typed as a boolean', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          expectTypeOf(result.isInitialLoading).toEqualTypeOf<boolean>()
        })
      })

      describe('data', () => {
        it('should be typed from the observed data type', () => {
          expectTypeOf<
            QueryObserverBaseResult<{ value: string }, CustomError>['data']
          >().toEqualTypeOf<{ value: string } | undefined>()
        })

        it('should stay possibly undefined on an isError check', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          if (result.isError) {
            expectTypeOf(result.data).toEqualTypeOf<
              { value: string } | undefined
            >()
          }
        })

        it('should be defined on a success status check', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          if (result.status === 'success') {
            expectTypeOf(result.data).toEqualTypeOf<{ value: string }>()
          }
        })

        it('should be undefined on a pending status check', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          if (result.status === 'pending') {
            expectTypeOf(result.data).toEqualTypeOf<undefined>()
          }
        })
      })

      describe('error', () => {
        it('should be typed from the observed error type', () => {
          expectTypeOf<
            QueryObserverBaseResult<{ value: string }, CustomError>['error']
          >().toEqualTypeOf<CustomError | null>()
        })

        it('should default to the default error type', () => {
          expectTypeOf<
            QueryObserverBaseResult<{ value: string }>['error']
          >().toEqualTypeOf<DefaultError | null>()
        })

        it('should be the observed error type on an isError check', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          if (result.isError) {
            expectTypeOf(result.error).toEqualTypeOf<DefaultError>()
          }
        })

        it('should be the observed error type on an error status check', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          const result = observer.getCurrentResult()

          if (result.status === 'error') {
            expectTypeOf(result.error).toEqualTypeOf<DefaultError>()
          }
        })
      })

      describe('isPending', () => {
        it('should be typed as a boolean', () => {
          expectTypeOf<
            QueryObserverBaseResult<{ value: string }, CustomError>['isPending']
          >().toEqualTypeOf<boolean>()
        })
      })

      describe('isSuccess', () => {
        it('should be typed as a boolean', () => {
          expectTypeOf<
            QueryObserverBaseResult<{ value: string }, CustomError>['isSuccess']
          >().toEqualTypeOf<boolean>()
        })
      })

      describe('isError', () => {
        it('should be typed as a boolean', () => {
          expectTypeOf<
            QueryObserverBaseResult<{ value: string }, CustomError>['isError']
          >().toEqualTypeOf<boolean>()
        })
      })

      describe('isLoadingError', () => {
        it('should be typed as a boolean', () => {
          expectTypeOf<
            QueryObserverBaseResult<
              { value: string },
              CustomError
            >['isLoadingError']
          >().toEqualTypeOf<boolean>()
        })
      })

      describe('isRefetchError', () => {
        it('should be typed as a boolean', () => {
          expectTypeOf<
            QueryObserverBaseResult<
              { value: string },
              CustomError
            >['isRefetchError']
          >().toEqualTypeOf<boolean>()
        })
      })

      describe('isPlaceholderData', () => {
        it('should be typed as a boolean', () => {
          expectTypeOf<
            QueryObserverBaseResult<
              { value: string },
              CustomError
            >['isPlaceholderData']
          >().toEqualTypeOf<boolean>()
        })
      })

      describe('failureReason', () => {
        it('should be typed from the observed error type', () => {
          const observer = new QueryObserver<boolean, CustomError>(
            queryClient,
            {
              queryKey: createKey(),
            },
          )

          expectTypeOf(
            observer.getCurrentResult().failureReason,
          ).toEqualTypeOf<CustomError | null>()
        })
      })

      describe('refetch', () => {
        it('should be typed from the observed types', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          expectTypeOf(
            observer.getCurrentResult().refetch,
          ).returns.toEqualTypeOf<
            Promise<QueryObserverResult<{ value: string }, DefaultError>>
          >()
        })

        it('should only accept RefetchOptions', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          expectTypeOf(
            observer.getCurrentResult().refetch,
          ).parameters.toEqualTypeOf<[options?: RefetchOptions]>()
        })
      })

      describe('status', () => {
        it('should be typed as the query status union', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          expectTypeOf(observer.getCurrentResult().status).toEqualTypeOf<
            'pending' | 'error' | 'success'
          >()
          expectTypeOf<QueryStatus>().toEqualTypeOf<
            'pending' | 'error' | 'success'
          >()
        })

        it('should be typed as the query status union on the base result', () => {
          expectTypeOf<
            QueryObserverBaseResult<{ value: string }, CustomError>['status']
          >().toEqualTypeOf<'pending' | 'error' | 'success'>()
        })
      })

      describe('fetchStatus', () => {
        it('should be typed as the fetch status union', () => {
          const observer = new QueryObserver(queryClient, {
            queryKey: createKey(),
            queryFn: () => Promise.resolve({ value: 'data' }),
          })

          expectTypeOf(observer.getCurrentResult().fetchStatus).toEqualTypeOf<
            'fetching' | 'paused' | 'idle'
          >()
        })
      })
    })

    describe('QueryObserverPendingResult', () => {
      it('should be extractable from the result union by its isPending literal', () => {
        type Pending = Extract<
          QueryObserverResult<{ value: string }>,
          { status: 'pending'; isLoading: boolean }
        >

        expectTypeOf<Pending['isPending']>().toEqualTypeOf<true>()
      })

      it('should pin every flag along with its data and error types', () => {
        const observer = new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        })

        const result = observer.getCurrentResult()

        if (result.isPending) {
          expectTypeOf(result.data).toEqualTypeOf<undefined>()
          expectTypeOf(result.error).toEqualTypeOf<null>()
          expectTypeOf(result.isError).toEqualTypeOf<false>()
          expectTypeOf(result.isPending).toEqualTypeOf<true>()
          expectTypeOf(result.isLoading).toEqualTypeOf<boolean>()
          expectTypeOf(result.isLoadingError).toEqualTypeOf<false>()
          expectTypeOf(result.isRefetchError).toEqualTypeOf<false>()
          expectTypeOf(result.status).toEqualTypeOf<'pending'>()
          expectTypeOf(result.isPlaceholderData).toEqualTypeOf<false>()
        }
      })

      it('should declare exactly the base and narrowed keys', () => {
        expectTypeOf<keyof QueryObserverPendingResult>().toEqualTypeOf<
          keyof QueryObserverBaseResult
        >()
      })
    })

    describe('QueryObserverLoadingResult', () => {
      it('should be extractable from the result union by its isLoading literal', () => {
        type Loading = Extract<
          QueryObserverResult<{ value: string }>,
          { isLoading: true }
        >

        expectTypeOf<Loading['isLoading']>().toEqualTypeOf<true>()
      })

      it('should pin every flag along with its data and error types', () => {
        const observer = new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        })

        const result = observer.getCurrentResult()

        if (result.isLoading) {
          expectTypeOf(result.data).toEqualTypeOf<undefined>()
          expectTypeOf(result.error).toEqualTypeOf<null>()
          expectTypeOf(result.isError).toEqualTypeOf<false>()
          expectTypeOf(result.isPending).toEqualTypeOf<true>()
          expectTypeOf(result.isLoading).toEqualTypeOf<true>()
          expectTypeOf(result.isLoadingError).toEqualTypeOf<false>()
          expectTypeOf(result.isRefetchError).toEqualTypeOf<false>()
          expectTypeOf(result.isSuccess).toEqualTypeOf<false>()
          expectTypeOf(result.status).toEqualTypeOf<'pending'>()
          expectTypeOf(result.isPlaceholderData).toEqualTypeOf<false>()
        }
      })

      it('should declare exactly the base and narrowed keys', () => {
        expectTypeOf<keyof QueryObserverLoadingResult>().toEqualTypeOf<
          keyof QueryObserverBaseResult
        >()
      })
    })

    describe('QueryObserverLoadingErrorResult', () => {
      it('should be extractable from the result union by its isLoadingError literal', () => {
        type LoadingError = Extract<
          QueryObserverResult<{ value: string }>,
          { isLoadingError: true }
        >

        expectTypeOf<LoadingError['isLoadingError']>().toEqualTypeOf<true>()
      })

      it('should pin every flag along with its data and error types', () => {
        const observer = new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        })

        const result = observer.getCurrentResult()

        if (result.isLoadingError) {
          expectTypeOf(result.data).toEqualTypeOf<undefined>()
          expectTypeOf(result.error).toEqualTypeOf<DefaultError>()
          expectTypeOf(result.isError).toEqualTypeOf<true>()
          expectTypeOf(result.isPending).toEqualTypeOf<false>()
          expectTypeOf(result.isLoading).toEqualTypeOf<false>()
          expectTypeOf(result.isLoadingError).toEqualTypeOf<true>()
          expectTypeOf(result.isRefetchError).toEqualTypeOf<false>()
          expectTypeOf(result.isSuccess).toEqualTypeOf<false>()
          expectTypeOf(result.status).toEqualTypeOf<'error'>()
          expectTypeOf(result.isPlaceholderData).toEqualTypeOf<false>()
        }
      })

      it('should declare exactly the base and narrowed keys', () => {
        expectTypeOf<keyof QueryObserverLoadingErrorResult>().toEqualTypeOf<
          keyof QueryObserverBaseResult
        >()
      })
    })

    describe('QueryObserverRefetchErrorResult', () => {
      it('should be extractable from the result union by its isRefetchError literal', () => {
        type RefetchError = Extract<
          QueryObserverResult<{ value: string }>,
          { isRefetchError: true }
        >

        expectTypeOf<RefetchError['isRefetchError']>().toEqualTypeOf<true>()
      })

      it('should pin every flag along with its data and error types', () => {
        const observer = new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        })

        const result = observer.getCurrentResult()

        if (result.isRefetchError) {
          expectTypeOf(result.data).toEqualTypeOf<{ value: string }>()
          expectTypeOf(result.error).toEqualTypeOf<DefaultError>()
          expectTypeOf(result.isError).toEqualTypeOf<true>()
          expectTypeOf(result.isPending).toEqualTypeOf<false>()
          expectTypeOf(result.isLoading).toEqualTypeOf<false>()
          expectTypeOf(result.isLoadingError).toEqualTypeOf<false>()
          expectTypeOf(result.isRefetchError).toEqualTypeOf<true>()
          expectTypeOf(result.isSuccess).toEqualTypeOf<false>()
          expectTypeOf(result.status).toEqualTypeOf<'error'>()
          expectTypeOf(result.isPlaceholderData).toEqualTypeOf<false>()
        }
      })

      it('should declare exactly the base and narrowed keys', () => {
        expectTypeOf<keyof QueryObserverRefetchErrorResult>().toEqualTypeOf<
          keyof QueryObserverBaseResult
        >()
      })
    })

    describe('QueryObserverSuccessResult', () => {
      it('should be extractable from the result union by its isSuccess literal', () => {
        type Success = Extract<
          QueryObserverResult<{ value: string }>,
          { status: 'success'; isPlaceholderData: false }
        >

        expectTypeOf<Success['isSuccess']>().toEqualTypeOf<true>()
      })

      it('should pin every flag along with its data and error types', () => {
        const observer = new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        })

        const result = observer.getCurrentResult()

        if (result.isSuccess) {
          expectTypeOf(result.data).toEqualTypeOf<{ value: string }>()
          expectTypeOf(result.error).toEqualTypeOf<null>()
          expectTypeOf(result.isError).toEqualTypeOf<false>()
          expectTypeOf(result.isPending).toEqualTypeOf<false>()
          expectTypeOf(result.isLoading).toEqualTypeOf<false>()
          expectTypeOf(result.isLoadingError).toEqualTypeOf<false>()
          expectTypeOf(result.isRefetchError).toEqualTypeOf<false>()
          expectTypeOf(result.isSuccess).toEqualTypeOf<true>()
          expectTypeOf(result.status).toEqualTypeOf<'success'>()
          expectTypeOf(result.isPlaceholderData).toEqualTypeOf<boolean>()
        }
      })

      it('should declare exactly the base and narrowed keys', () => {
        expectTypeOf<keyof QueryObserverSuccessResult>().toEqualTypeOf<
          keyof QueryObserverBaseResult
        >()
      })
    })

    describe('QueryObserverPlaceholderResult', () => {
      it('should be extractable from the result union by its isPlaceholderData literal', () => {
        type Placeholder = Extract<
          QueryObserverResult<{ value: string }>,
          { isPlaceholderData: true }
        >

        expectTypeOf<Placeholder['isPlaceholderData']>().toEqualTypeOf<true>()
      })

      it('should pin every flag along with its data and error types', () => {
        const observer = new QueryObserver(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        })

        const result = observer.getCurrentResult()

        if (result.isPlaceholderData) {
          expectTypeOf(result.data).toEqualTypeOf<{ value: string }>()
          expectTypeOf(result.error).toEqualTypeOf<null>()
          expectTypeOf(result.isError).toEqualTypeOf<false>()
          expectTypeOf(result.isPending).toEqualTypeOf<false>()
          expectTypeOf(result.isLoading).toEqualTypeOf<false>()
          expectTypeOf(result.isLoadingError).toEqualTypeOf<false>()
          expectTypeOf(result.isRefetchError).toEqualTypeOf<false>()
          expectTypeOf(result.isSuccess).toEqualTypeOf<true>()
          expectTypeOf(result.status).toEqualTypeOf<'success'>()
          expectTypeOf(result.isPlaceholderData).toEqualTypeOf<true>()
        }
      })

      it('should declare exactly the base and narrowed keys', () => {
        expectTypeOf<keyof QueryObserverPlaceholderResult>().toEqualTypeOf<
          keyof QueryObserverBaseResult
        >()
      })
    })

    describe('DefinedQueryObserverResult', () => {
      it('should only hold the branches that always have data', () => {
        expectTypeOf<
          DefinedQueryObserverResult<{ value: string }, CustomError>
        >().toEqualTypeOf<
          | QueryObserverRefetchErrorResult<{ value: string }, CustomError>
          | QueryObserverSuccessResult<{ value: string }, CustomError>
        >()
      })

      it('should always define data on every one of its branches', () => {
        expectTypeOf<
          DefinedQueryObserverResult<{ value: string }>['data']
        >().toEqualTypeOf<{ value: string }>()
      })

      it('should be a subset of the result union', () => {
        expectTypeOf<
          Exclude<
            DefinedQueryObserverResult<{ value: string }>,
            QueryObserverResult<{ value: string }>
          >
        >().toEqualTypeOf<never>()
      })

      it('should default its data to unknown and its error to the default error', () => {
        expectTypeOf<DefinedQueryObserverResult>().toEqualTypeOf<
          DefinedQueryObserverResult<unknown, DefaultError>
        >()
      })
    })
  })

  describe('setOptions', () => {
    it('should keep the observed data type in the options it is given', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      observer.setOptions({
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
        select: (data) => {
          expectTypeOf(data).toEqualTypeOf<{ value: string }>()
          return data
        },
      })

      observer.setOptions({
        queryKey: createKey(),
        // @ts-expect-error the queryFn must return the observed data type
        queryFn: () => 42,
      })
    })
  })

  describe('options', () => {
    it('should expose the observed types through the options it holds', () => {
      const observer = new QueryObserver<{ value: string }, CustomError>(
        queryClient,
        {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        },
      )

      expectTypeOf<
        Extract<
          typeof observer.options.throwOnError,
          (...args: Array<any>) => any
        >
      >()
        .parameter(0)
        .toEqualTypeOf<CustomError>()
      expectTypeOf(observer.options.select).toEqualTypeOf<
        ((data: { value: string }) => { value: string }) | undefined
      >()
    })
  })

  describe('getOptimisticResult', () => {
    it('should be typed from the options it is given', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      const options = queryClient.defaultQueryOptions({
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(observer.getOptimisticResult(options)).toEqualTypeOf<
        QueryObserverResult<{ value: string }, DefaultError>
      >()

      const withCustomError = new QueryObserver<{ value: string }, CustomError>(
        queryClient,
        {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        },
      )

      const customErrorOptions = queryClient.defaultQueryOptions<
        { value: string },
        CustomError
      >({
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(
        withCustomError.getOptimisticResult(customErrorOptions),
      ).toEqualTypeOf<QueryObserverResult<{ value: string }, CustomError>>()

      expectTypeOf(observer.getOptimisticResult)
        .parameter(0)
        .toEqualTypeOf<typeof options>()
    })

    it('should require the options that are always defaulted', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      type Options = Parameters<typeof observer.getOptimisticResult>[0]
      type OptionalKeys = {
        [K in keyof Options]-?: {} extends Pick<Options, K> ? K : never
      }[keyof Options]

      expectTypeOf<
        'throwOnError' extends OptionalKeys ? true : false
      >().toEqualTypeOf<false>()
      expectTypeOf<
        'refetchOnReconnect' extends OptionalKeys ? true : false
      >().toEqualTypeOf<false>()
      expectTypeOf<
        'queryHash' extends OptionalKeys ? true : false
      >().toEqualTypeOf<false>()
      expectTypeOf<Options['select']>().toEqualTypeOf<
        ((data: { value: string }) => { value: string }) | undefined
      >()
      expectTypeOf<Options['_optimisticResults']>().toEqualTypeOf<
        'optimistic' | 'isRestoring' | undefined
      >()
      expectTypeOf<Options['_defaulted']>().toEqualTypeOf<boolean | undefined>()
    })
  })

  describe('getCurrentResult', () => {
    it('should be typed from the observed types', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(observer.getCurrentResult()).toEqualTypeOf<
        QueryObserverResult<{ value: string }, DefaultError>
      >()

      const withCustomError = new QueryObserver<{ value: string }, CustomError>(
        queryClient,
        {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        },
      )

      expectTypeOf(withCustomError.getCurrentResult()).toEqualTypeOf<
        QueryObserverResult<{ value: string }, CustomError>
      >()
    })
  })

  describe('trackResult', () => {
    it('should return the same result type it is given', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(
        observer.trackResult(observer.getCurrentResult()),
      ).toEqualTypeOf<QueryObserverResult<{ value: string }, DefaultError>>()

      const withCustomError = new QueryObserver<{ value: string }, CustomError>(
        queryClient,
        {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        },
      )

      expectTypeOf(
        withCustomError.trackResult(withCustomError.getCurrentResult()),
      ).toEqualTypeOf<QueryObserverResult<{ value: string }, CustomError>>()

      expectTypeOf(observer.trackResult)
        .parameter(0)
        .toEqualTypeOf<QueryObserverResult<{ value: string }, DefaultError>>()

      expectTypeOf(withCustomError.trackResult)
        .parameter(0)
        .toEqualTypeOf<QueryObserverResult<{ value: string }, CustomError>>()
    })

    it('should type the tracked property in the onPropTracked callback', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      observer.trackResult(observer.getCurrentResult(), (key) => {
        expectTypeOf(key).toEqualTypeOf<keyof QueryObserverResult>()
      })
    })
  })

  describe('trackProp', () => {
    it('should only accept a key of the result', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(observer.trackProp).parameters.toEqualTypeOf<
        [key: keyof QueryObserverResult]
      >()
    })
  })

  describe('getCurrentQuery', () => {
    it('should carry the observed types into the query state', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(observer.getCurrentQuery().state.data).toEqualTypeOf<
        { value: string } | undefined
      >()
      expectTypeOf(
        observer.getCurrentQuery().state.error,
      ).toEqualTypeOf<DefaultError | null>()

      const withCustomError = new QueryObserver<{ value: string }, CustomError>(
        queryClient,
        {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        },
      )

      expectTypeOf(
        withCustomError.getCurrentQuery().state.error,
      ).toEqualTypeOf<CustomError | null>()
      expectTypeOf(
        withCustomError.getCurrentQuery().state.fetchFailureReason,
      ).toEqualTypeOf<CustomError | null>()
    })

    it('should keep the data type from before select', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ count: 1 }),
        select: (data) => data.count,
      })

      expectTypeOf(observer.getCurrentQuery().state.data).toEqualTypeOf<
        { count: number } | undefined
      >()
    })

    it('should preserve a literal queryKey', () => {
      const key = ['a', 1] as const

      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn: () => Promise.resolve('data'),
      })

      expectTypeOf(observer.getCurrentQuery().queryKey).toEqualTypeOf<
        readonly ['a', 1]
      >()
    })

    it('should type the counters and timestamps of the query state as numbers', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      const state = observer.getCurrentQuery().state

      expectTypeOf(state.dataUpdateCount).toEqualTypeOf<number>()
      expectTypeOf(state.dataUpdatedAt).toEqualTypeOf<number>()
      expectTypeOf(state.errorUpdateCount).toEqualTypeOf<number>()
      expectTypeOf(state.errorUpdatedAt).toEqualTypeOf<number>()
      expectTypeOf(state.fetchFailureCount).toEqualTypeOf<number>()
    })

    it('should always declare data on the query state', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      type State = (typeof observer)['getCurrentQuery'] extends () => {
        state: infer TState
      }
        ? TState
        : never
      type OptionalKeys = {
        [K in keyof State]-?: {} extends Pick<State, K> ? K : never
      }[keyof State]

      expectTypeOf<
        'data' extends OptionalKeys ? true : false
      >().toEqualTypeOf<false>()
    })

    it('should type the remaining fields of the query state', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      const state = observer.getCurrentQuery().state

      expectTypeOf(observer.getCurrentQuery().queryHash).toEqualTypeOf<string>()
      expectTypeOf(state.isInvalidated).toEqualTypeOf<boolean>()
      expectTypeOf(state.fetchMeta).toEqualTypeOf<{
        fetchMore?: { direction: 'forward' | 'backward' }
      } | null>()
      expectTypeOf(state.status).toEqualTypeOf<
        'pending' | 'error' | 'success'
      >()
      expectTypeOf(state.fetchStatus).toEqualTypeOf<
        'fetching' | 'paused' | 'idle'
      >()
    })

    it('should keep the query state and its own fields writable', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      type CurrentQuery = ReturnType<typeof observer.getCurrentQuery>
      type Fields = Pick<CurrentQuery, 'queryKey' | 'queryHash' | 'state'>
      type State = CurrentQuery['state']

      expectTypeOf<Fields>().toEqualTypeOf<{
        -readonly [K in keyof Fields]: Fields[K]
      }>()
      expectTypeOf<State>().toEqualTypeOf<{
        -readonly [K in keyof State]: State[K]
      }>()
    })
  })

  describe('refetch', () => {
    it('should resolve with an unknown data type when no type parameter is given', () => {
      expectTypeOf<
        Awaited<ReturnType<QueryObserver['refetch']>>
      >().toEqualTypeOf<QueryObserverResult<unknown, DefaultError>>()
    })

    it('should resolve with the observed result type', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(observer.refetch()).toEqualTypeOf<
        Promise<QueryObserverResult<{ value: string }, DefaultError>>
      >()

      const withCustomError = new QueryObserver<{ value: string }, CustomError>(
        queryClient,
        {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        },
      )

      expectTypeOf(withCustomError.refetch()).toEqualTypeOf<
        Promise<QueryObserverResult<{ value: string }, CustomError>>
      >()
    })

    it('should only accept RefetchOptions', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(observer.refetch).parameters.toEqualTypeOf<
        [options?: RefetchOptions]
      >()
      expectTypeOf<RefetchOptions>().toEqualTypeOf<{
        throwOnError?: boolean
        cancelRefetch?: boolean
      }>()
    })
  })

  describe('fetchOptimistic', () => {
    it('should keep the observed types in its options and result', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(observer.fetchOptimistic).returns.toEqualTypeOf<
        Promise<QueryObserverResult<{ value: string }, DefaultError>>
      >()

      observer.fetchOptimistic({
        queryKey: createKey(),
        // @ts-expect-error the queryFn must return the observed data type
        queryFn: () => 42,
      })

      const withCustomError = new QueryObserver<{ value: string }, CustomError>(
        queryClient,
        {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        },
      )

      expectTypeOf(withCustomError.fetchOptimistic).returns.toEqualTypeOf<
        Promise<QueryObserverResult<{ value: string }, CustomError>>
      >()

      expectTypeOf(observer.fetchOptimistic)
        .parameter(0)
        .toHaveProperty('select')
        .toEqualTypeOf<
          ((data: { value: string }) => { value: string }) | undefined
        >()
    })
  })

  describe('subscribe', () => {
    it('should return an unsubscribe function', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve('data'),
      })

      expectTypeOf(observer.subscribe(() => {})).toEqualTypeOf<() => void>()
    })
  })

  describe('destroy', () => {
    it('should return void', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(observer.destroy).returns.toEqualTypeOf<void>()
    })
  })

  describe('updateResult', () => {
    it('should return void', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(observer.updateResult).returns.toEqualTypeOf<void>()
    })
  })

  describe('onQueryUpdate', () => {
    it('should return void', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(observer.onQueryUpdate).returns.toEqualTypeOf<void>()
    })
  })

  describe('shouldFetchOnReconnect', () => {
    it('should return a boolean', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(
        observer.shouldFetchOnReconnect,
      ).returns.toEqualTypeOf<boolean>()
    })
  })

  describe('shouldFetchOnWindowFocus', () => {
    it('should return a boolean', () => {
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: () => Promise.resolve({ value: 'data' }),
      })

      expectTypeOf(
        observer.shouldFetchOnWindowFocus,
      ).returns.toEqualTypeOf<boolean>()
    })
  })
})
