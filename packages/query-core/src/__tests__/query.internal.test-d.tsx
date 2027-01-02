import { createKey } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expectTypeOf, it } from 'vitest'
import { QueryClient } from '..'
import type { QueryOptions, QueryState } from '..'
import type {
  Action,
  FetchDirection,
  FetchMeta,
  FetchOptions,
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
        updatedAt?: number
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
    it('should return a complete state with the fields of a new fetch', () => {
      expectTypeOf<ReturnType<typeof fetchState>>().toExtend<
        QueryState<unknown, unknown> & {
          readonly fetchFailureCount: 0
          readonly fetchFailureReason: null
          readonly fetchStatus: 'fetching' | 'paused'
        }
      >()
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
          signal?: AbortSignal,
        ]
      >()
    })
  })
})
