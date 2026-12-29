import { createKey } from '@tanstack/query-test-utils'
import { createQuery, queryOptions } from '@tanstack/svelte-query'
import { describe, expectTypeOf, it } from 'vitest'
import type {
  Query,
  QueryFunctionContext,
  QueryKey,
  QueryPersister,
} from '@tanstack/query-core'

describe('createQuery', () => {
  it('should return the correct states for a successful query', () => {
    const key = createKey()
    const query = createQuery<string, Error>(() => ({
      queryKey: key,
      queryFn: () => Promise.resolve('test'),
    }))

    if (query.isPending) {
      expectTypeOf(query.data).toEqualTypeOf<undefined>()
      expectTypeOf(query.error).toEqualTypeOf<null>()
    } else if (query.isLoadingError) {
      expectTypeOf(query.data).toEqualTypeOf<undefined>()
      expectTypeOf(query.error).toEqualTypeOf<Error>()
    } else {
      expectTypeOf(query.data).toEqualTypeOf<string>()
      expectTypeOf(query.error).toEqualTypeOf<Error | null>()
    }
  })

  it('should allow a per-query persister', () => {
    const persister = undefined as unknown as <T, TQueryKey extends QueryKey>(
      queryFn: (context: QueryFunctionContext<TQueryKey>) => T | Promise<T>,
      context: QueryFunctionContext<TQueryKey>,
      query: Query,
    ) => Promise<T>

    const query = createQuery(() => ({
      queryKey: createKey(),
      queryFn: () => Promise.resolve(['todo']),
      persister,
    }))

    expectTypeOf(query.data).toEqualTypeOf<Array<string> | undefined>()

    createQuery(() => ({
      queryKey: createKey(),
      queryFn: () => Promise.resolve(['todo']),
      // @ts-expect-error persister returns number, queryFn returns string[]
      persister: undefined as unknown as QueryPersister<number>,
    }))
  })

  describe('initialData', () => {
    describe('Config object overload', () => {
      it('should always define TData when initialData is provided as an object', () => {
        const key = createKey()
        const query = createQuery(() => ({
          queryKey: key,
          queryFn: () => ({ wow: true }),
          initialData: { wow: true },
        }))

        expectTypeOf(query.data).toEqualTypeOf<{ wow: boolean }>()
      })

      it('should define TData when passed through queryOptions', () => {
        const key = createKey()
        const options = queryOptions({
          queryKey: key,
          queryFn: () => ({ wow: true }),
          initialData: { wow: true },
        })
        const query = createQuery(() => options)

        expectTypeOf(query.data).toEqualTypeOf<{ wow: boolean }>()
      })

      it('should always define TData when initialData is provided as a function which ALWAYS returns the data', () => {
        const key = createKey()
        const query = createQuery(() => ({
          queryKey: key,
          queryFn: () => ({ wow: true }),
          initialData: () => ({ wow: true }),
        }))

        expectTypeOf(query.data).toEqualTypeOf<{ wow: boolean }>()
      })

      it('should have undefined in the TData union when initialData is NOT provided', () => {
        const key = createKey()
        const query = createQuery(() => ({
          queryKey: key,
          queryFn: () => ({ wow: true }),
        }))

        expectTypeOf(query.data).toEqualTypeOf<{ wow: boolean } | undefined>()
      })

      it('should have undefined in the TData union when initialData is provided as a function which can return undefined', () => {
        const key = createKey()
        const query = createQuery(() => ({
          queryKey: key,
          queryFn: () => ({ wow: true }),
          initialData: () => undefined as { wow: boolean } | undefined,
        }))

        expectTypeOf(query.data).toEqualTypeOf<{ wow: boolean } | undefined>()
      })
    })

    describe('Query key overload', () => {
      it('should always define TData when initialData is provided', () => {
        const key = createKey()
        const query = createQuery(() => ({
          queryKey: key,
          queryFn: () => ({ wow: true }),
          initialData: { wow: true },
        }))

        expectTypeOf(query.data).toEqualTypeOf<{ wow: boolean }>()
      })

      it('should have undefined in the TData union when initialData is NOT provided', () => {
        const key = createKey()
        const query = createQuery(() => ({
          queryKey: key,
          queryFn: () => ({ wow: true }),
        }))

        expectTypeOf(query.data).toEqualTypeOf<{ wow: boolean } | undefined>()
      })
    })

    describe('Query key and func', () => {
      it('should always define TData when initialData is provided', () => {
        const key = createKey()
        const query = createQuery(() => ({
          queryKey: key,
          queryFn: () => ({ wow: true }),
          initialData: { wow: true },
        }))

        expectTypeOf(query.data).toEqualTypeOf<{ wow: boolean }>()
      })

      it('should have undefined in the TData union when initialData is NOT provided', () => {
        const key = createKey()
        const query = createQuery(() => ({
          queryKey: key,
          queryFn: () => ({ wow: true }),
        }))

        expectTypeOf(query.data).toEqualTypeOf<{ wow: boolean } | undefined>()
      })
    })
  })

  describe('generic queryFn', () => {
    it('should infer the result type from a generic query function', () => {
      const key = createKey()

      function queryFn<T = string>(): Promise<T> {
        return Promise.resolve({} as T)
      }

      const query = createQuery(() => ({
        queryKey: key,
        queryFn: () => queryFn(),
      }))

      expectTypeOf(query.data).toEqualTypeOf<string | undefined>()
      expectTypeOf(query.error).toEqualTypeOf<Error | null>()
    })
  })
})
