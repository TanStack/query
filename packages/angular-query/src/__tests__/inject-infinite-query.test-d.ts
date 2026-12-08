import { select } from '@tanstack/query-core'
import { describe, expectTypeOf, it } from 'vitest'
import {
  infiniteQueryOptions,
  injectInfiniteQuery,
  skipToken,
  toResource,
} from '..'
import type { Signal } from '@angular/core'
import type { InfiniteData } from '@tanstack/query-core'
import type { CreateInfiniteQueryOptions, CreateInfiniteQueryResult } from '..'

describe('injectInfiniteQuery', () => {
  it('should support reading data from a generic result type', () => {
    const readPages = <T extends InfiniteData<{ id: number }>>(
      query: CreateInfiniteQueryResult<T>,
    ) => query.data()?.pages

    expectTypeOf(readPages).toBeCallableWith(
      {} as CreateInfiniteQueryResult<InfiniteData<{ id: number }>>,
    )
  })

  it('should expose status predicates as Angular signals', () => {
    const query = injectInfiniteQuery(() => ({
      queryKey: ['infiniteQuery'],
      queryFn: ({ pageParam }) => Promise.resolve('data on page ' + pageParam),
      initialPageParam: 0,
      getNextPageParam: () => 12,
    }))

    expectTypeOf(query.isSuccess).toExtend<Signal<boolean>>()
    expectTypeOf(query.isError).toExtend<Signal<boolean>>()
    expectTypeOf(query.isPending).toExtend<Signal<boolean>>()
  })

  describe('initialData', () => {
    it('should narrow a defined result after an isError check', () => {
      const query = injectInfiniteQuery(() => ({
        queryKey: ['infiniteQuery'],
        queryFn: ({ pageParam }) =>
          Promise.resolve('data on page ' + pageParam),
        initialData: { pages: ['initial data'], pageParams: [0] },
        initialPageParam: 0,
        getNextPageParam: () => 12,
      }))

      if (query.isError()) {
        expectTypeOf(query.error).toEqualTypeOf<Signal<Error>>()
      }

      expectTypeOf(toResource(query).value).toEqualTypeOf<
        Signal<InfiniteData<string, unknown>>
      >()

      // @ts-expect-error Resources are created explicitly with toResource.
      query.resource
    })

    it('should keep data possibly undefined when initialData is undefined', () => {
      const query = injectInfiniteQuery(() => ({
        queryKey: ['infiniteQuery'],
        queryFn: ({ pageParam }) =>
          Promise.resolve('data on page ' + pageParam),
        initialData: undefined,
        initialPageParam: 0,
        getNextPageParam: () => 12,
      }))

      expectTypeOf(query.data).toEqualTypeOf<
        Signal<undefined> | Signal<InfiniteData<string, unknown>>
      >()
    })
  })

  describe('Discriminated union return type', () => {
    it('should have possibly undefined data by default', () => {
      const query = injectInfiniteQuery(() => ({
        queryKey: ['infiniteQuery'],
        queryFn: ({ pageParam }) =>
          Promise.resolve('data on page ' + pageParam),
        initialPageParam: 0,
        getNextPageParam: () => 12,
      }))

      expectTypeOf(query.data).toEqualTypeOf<
        Signal<undefined> | Signal<InfiniteData<string, unknown>>
      >()
    })

    it('should have defined data when query is success', () => {
      const query = injectInfiniteQuery(() => ({
        queryKey: ['infiniteQuery'],
        queryFn: ({ pageParam }) =>
          Promise.resolve('data on page ' + pageParam),
        initialPageParam: 0,
        getNextPageParam: () => 12,
      }))

      if (query.isSuccess()) {
        expectTypeOf(query.data).toEqualTypeOf<
          Signal<InfiniteData<string, unknown>>
        >()
        expectTypeOf(toResource(query).value).toEqualTypeOf<
          Signal<InfiniteData<string, unknown>>
        >()
      }
    })

    it('should have null error when query is success', () => {
      const query = injectInfiniteQuery(() => ({
        queryKey: ['infiniteQuery'],
        queryFn: ({ pageParam }) =>
          Promise.resolve('data on page ' + pageParam),
        initialPageParam: 0,
        getNextPageParam: () => 12,
      }))

      if (query.isSuccess()) {
        expectTypeOf(query.error).toEqualTypeOf<Signal<null>>()
      }
    })

    it('should have undefined data when query is pending', () => {
      const query = injectInfiniteQuery(() => ({
        queryKey: ['infiniteQuery'],
        queryFn: ({ pageParam }) =>
          Promise.resolve('data on page ' + pageParam),
        initialPageParam: 0,
        getNextPageParam: () => 12,
      }))

      if (query.isPending()) {
        expectTypeOf(query.data).toEqualTypeOf<Signal<undefined>>()
      }
    })

    it('should have defined error when query is error', () => {
      const query = injectInfiniteQuery(() => ({
        queryKey: ['infiniteQuery'],
        queryFn: ({ pageParam }) =>
          Promise.resolve('data on page ' + pageParam),
        initialPageParam: 0,
        getNextPageParam: () => 12,
      }))

      if (query.isError()) {
        expectTypeOf(query.error).toEqualTypeOf<Signal<Error>>()
      }
    })
  })

  it('should provide the correct types to the select function', () => {
    const query = injectInfiniteQuery(() =>
      infiniteQueryOptions({
        queryKey: ['infiniteQuery'],
        queryFn: ({ pageParam }: { pageParam: number }) =>
          Promise.resolve('data on page ' + pageParam),
        initialPageParam: 0,
        getNextPageParam: () => 12,
        select: select((data) => {
          expectTypeOf(data).toEqualTypeOf<InfiniteData<string, number>>()
          return data
        }),
      }),
    )

    expectTypeOf(query.data).toEqualTypeOf<
      Signal<undefined> | Signal<InfiniteData<string, number>>
    >()
  })

  it('should work when queryFn is skipToken', () => {
    const query = injectInfiniteQuery(() => ({
      queryKey: ['infiniteQuery'],
      queryFn: skipToken,
      initialPageParam: 0,
      getNextPageParam: () => 1,
    }))

    // TPageParam falls back to `unknown` here (unlike `infiniteQueryOptions`, which infers
    // `number` for the same options) because there's no skipToken-specific overload to carry it.
    expectTypeOf(query.data()).toEqualTypeOf<
      InfiniteData<unknown, unknown> | undefined
    >()
  })
})

describe('injectInfiniteQuery options', () => {
  it('should omit observer error reporting options', () => {
    expectTypeOf<CreateInfiniteQueryOptions>().not.toHaveProperty(
      'throwOnError',
    )
  })
})
