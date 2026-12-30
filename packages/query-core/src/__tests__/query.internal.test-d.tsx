import { createKey } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expectTypeOf, it } from 'vitest'
import { QueryClient } from '..'
import type {
  DefaultError,
  Query,
  QueryKey,
  QueryOptions,
  QueryState,
} from '..'
import type {
  Action,
  FetchContext,
  FetchDirection,
  FetchMeta,
  FetchOptions,
  QueryBehavior,
  fetchState,
} from '../query'

class CustomError extends Error {
  override name = 'CustomError' as const
}

describe('query', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient()
    queryClient.mount()
  })

  afterEach(() => {
    queryClient.clear()
  })

  describe('QueryState', () => {
    it('should declare every field with its own type', () => {
      expectTypeOf<QueryState<{ value: string }, CustomError>>().toEqualTypeOf<{
        data: { value: string } | undefined
        dataUpdateCount: number
        dataUpdatedAt: number
        error: CustomError | null
        errorUpdateCount: number
        errorUpdatedAt: number
        fetchFailureCount: number
        fetchFailureReason: CustomError | null
        fetchMeta: FetchMeta | null
        isInvalidated: boolean
        status: 'pending' | 'error' | 'success'
        fetchStatus: 'fetching' | 'paused' | 'idle'
      }>()
    })
  })

  describe('FetchMeta', () => {
    it('should carry an optional fetchMore direction', () => {
      expectTypeOf<FetchMeta>().toEqualTypeOf<{
        fetchMore?: { direction: 'forward' | 'backward' }
      }>()
    })
  })

  describe('FetchDirection', () => {
    it('should be the forward and backward literals', () => {
      expectTypeOf<FetchDirection>().toEqualTypeOf<'forward' | 'backward'>()
    })
  })

  describe('FetchOptions', () => {
    it('should type its initialPromise from its data type', () => {
      expectTypeOf<FetchOptions<{ value: string }>>().toEqualTypeOf<{
        cancelRefetch?: boolean
        meta?: FetchMeta
        initialPromise?: Promise<{ value: string }>
      }>()
    })

    it('should default its data type to unknown', () => {
      expectTypeOf<FetchOptions['initialPromise']>().toEqualTypeOf<
        Promise<unknown> | undefined
      >()
    })
  })

  describe('QueryBehavior', () => {
    it('should type the fetch context given to onFetch', () => {
      const behavior: QueryBehavior<
        { value: string },
        CustomError,
        { value: string },
        readonly ['a', 1]
      > = {
        onFetch: (context, query) => {
          expectTypeOf(context).toEqualTypeOf<
            FetchContext<
              { value: string },
              CustomError,
              { value: string },
              readonly ['a', 1]
            >
          >()
          expectTypeOf(query).toEqualTypeOf<Query>()
        },
      }

      expectTypeOf(behavior.onFetch).returns.toEqualTypeOf<void>()
    })

    it('should declare onFetch as its only, required member', () => {
      expectTypeOf<keyof QueryBehavior>().toEqualTypeOf<'onFetch'>()
      expectTypeOf<QueryBehavior>().toEqualTypeOf<{
        onFetch: (
          context: FetchContext<unknown, DefaultError, unknown, QueryKey>,
          query: Query,
        ) => void
      }>()
    })

    it('should default its type parameters', () => {
      expectTypeOf<QueryBehavior>().toEqualTypeOf<
        QueryBehavior<unknown, DefaultError, unknown, QueryKey>
      >()
    })

    it('should default its data type to its query fn data type', () => {
      expectTypeOf<QueryBehavior<{ value: string }>>().toEqualTypeOf<
        QueryBehavior<
          { value: string },
          DefaultError,
          { value: string },
          QueryKey
        >
      >()
    })
  })

  describe('FetchContext', () => {
    it('should declare exactly its own keys', () => {
      type TestFetchContext = FetchContext<
        { value: string },
        CustomError,
        { value: string },
        readonly ['a', 1]
      >

      expectTypeOf<keyof TestFetchContext>().toEqualTypeOf<
        | 'fetchFn'
        | 'fetchOptions'
        | 'signal'
        | 'options'
        | 'client'
        | 'queryKey'
        | 'state'
      >()
    })

    it('should type its fetchFn, signal and client', () => {
      type TestFetchContext = FetchContext<
        { value: string },
        CustomError,
        { value: string },
        readonly ['a', 1]
      >

      expectTypeOf<TestFetchContext['fetchFn']>().toEqualTypeOf<
        () => unknown | Promise<unknown>
      >()
      expectTypeOf<TestFetchContext['signal']>().toEqualTypeOf<AbortSignal>()
      expectTypeOf<TestFetchContext['client']>().toEqualTypeOf<QueryClient>()
    })

    it('should type its fetchOptions as optional and data-agnostic', () => {
      type TestFetchContext = FetchContext<
        { value: string },
        CustomError,
        { value: string },
        readonly ['a', 1]
      >

      // `Pick` rather than an index access: `T['k']` strips the `?` modifier,
      // so an index access cannot tell `fetchOptions?: X` from
      // `fetchOptions: X | undefined`.
      expectTypeOf<Pick<TestFetchContext, 'fetchOptions'>>().toEqualTypeOf<{
        fetchOptions?: FetchOptions<unknown>
      }>()
    })

    it('should carry its data and error types into its state', () => {
      type TestFetchContext = FetchContext<
        { value: string },
        CustomError,
        { value: string },
        readonly ['a', 1]
      >

      expectTypeOf<TestFetchContext['state']>().toEqualTypeOf<
        QueryState<{ value: string }, CustomError>
      >()
    })

    it('should keep its own queryKey while widening the queryKey of its options', () => {
      type TestFetchContext = FetchContext<
        { value: string },
        CustomError,
        { value: string },
        readonly ['a', 1]
      >

      expectTypeOf<TestFetchContext['queryKey']>().toEqualTypeOf<
        readonly ['a', 1]
      >()
      expectTypeOf<TestFetchContext['options']>().toEqualTypeOf<
        QueryOptions<{ value: string }, CustomError, { value: string }, any>
      >()
    })
  })

  describe('Action', () => {
    it('should discriminate the failed action by its type literal', () => {
      expectTypeOf<
        Extract<Action<{ value: string }, CustomError>, { type: 'failed' }>
      >().toEqualTypeOf<{
        type: 'failed'
        failureCount: number
        error: CustomError
      }>()
    })

    it('should discriminate the fetch action by its type literal', () => {
      expectTypeOf<
        Extract<Action<{ value: string }, CustomError>, { type: 'fetch' }>
      >().toEqualTypeOf<{ type: 'fetch'; meta?: FetchMeta }>()
    })

    it('should discriminate the success action by its type literal', () => {
      expectTypeOf<
        Extract<Action<{ value: string }, CustomError>, { type: 'success' }>
      >().toEqualTypeOf<{
        data: { value: string } | undefined
        type: 'success'
        dataUpdatedAt?: number
        manual?: boolean
      }>()
    })

    it('should discriminate the error action by its type literal', () => {
      expectTypeOf<
        Extract<Action<{ value: string }, CustomError>, { type: 'error' }>
      >().toEqualTypeOf<{ type: 'error'; error: CustomError }>()
    })

    it('should discriminate the invalidate action by its type literal', () => {
      expectTypeOf<
        Extract<Action<{ value: string }, CustomError>, { type: 'invalidate' }>
      >().toEqualTypeOf<{ type: 'invalidate' }>()
    })

    it('should discriminate the pause action by its type literal', () => {
      expectTypeOf<
        Extract<Action<{ value: string }, CustomError>, { type: 'pause' }>
      >().toEqualTypeOf<{ type: 'pause' }>()
    })

    it('should discriminate the continue action by its type literal', () => {
      expectTypeOf<
        Extract<Action<{ value: string }, CustomError>, { type: 'continue' }>
      >().toEqualTypeOf<{ type: 'continue' }>()
    })

    it('should discriminate the setState action by its type literal', () => {
      expectTypeOf<
        Extract<Action<{ value: string }, CustomError>, { type: 'setState' }>
      >().toEqualTypeOf<{
        type: 'setState'
        state: Partial<QueryState<{ value: string }, CustomError>>
      }>()
    })

    it('should union exactly the eight action type literals', () => {
      expectTypeOf<
        Action<{ value: string }, CustomError>['type']
      >().toEqualTypeOf<
        | 'continue'
        | 'error'
        | 'failed'
        | 'fetch'
        | 'invalidate'
        | 'pause'
        | 'setState'
        | 'success'
      >()
    })
  })

  describe('fetchState', () => {
    it('should return the fetching fields it resets', () => {
      expectTypeOf<ReturnType<typeof fetchState>>().toEqualTypeOf<{
        readonly fetchFailureCount: 0
        readonly fetchFailureReason: null
        readonly fetchStatus: 'fetching' | 'paused'
        readonly error?: null
        readonly status?: 'pending'
      }>()
    })
  })

  describe('fetch', () => {
    it('should resolve with its data type while typing its fetch options from its query fn data type', () => {
      const query = queryClient
        .getQueryCache()
        .build<{ value: string }, CustomError, number>(queryClient, {
          queryKey: createKey(),
          queryFn: () => Promise.resolve({ value: 'data' }),
        })

      expectTypeOf(query.fetch).returns.toEqualTypeOf<Promise<number>>()
      expectTypeOf(query.fetch).parameters.toEqualTypeOf<
        [
          options?: QueryOptions<
            { value: string },
            CustomError,
            number,
            ReadonlyArray<unknown>
          >,
          fetchOptions?: FetchOptions<{ value: string }>,
        ]
      >()
    })
  })
})
