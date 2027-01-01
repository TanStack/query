import { useInfiniteQuery } from '@tanstack/preact-query'
import { QueryClient } from '@tanstack/query-core'
import { createKey } from '@tanstack/query-test-utils'
import { describe, expectTypeOf, it } from 'vitest'
import type { UseInfiniteQueryOptions } from '@tanstack/preact-query'
import type { InfiniteData } from '@tanstack/query-core'

describe('pageParam', () => {
  it('should define type of param passed to queryFunctionContext with initialPageParam', () => {
    useInfiniteQuery({
      queryKey: createKey(),
      queryFn: ({ pageParam }) => {
        expectTypeOf(pageParam).toEqualTypeOf<number>()
      },
      initialPageParam: 1,
      getNextPageParam: () => undefined,
    })
  })

  it('should infer string cursors with defined initial data', () => {
    const { data } = useInfiniteQuery({
      queryKey: createKey(),
      queryFn: () => 1,
      initialPageParam: 'start',
      getNextPageParam: () => undefined,
      initialData: { pages: [1], pageParams: ['start'] },
    })

    expectTypeOf(data).toEqualTypeOf<InfiniteData<number, string>>()
  })

  it('should pass direction to queryFn of useInfiniteQuery', () => {
    useInfiniteQuery({
      queryKey: createKey(),
      queryFn: ({ direction }) => {
        expectTypeOf(direction).toEqualTypeOf<'forward' | 'backward'>()
      },
      initialPageParam: 1,
      getNextPageParam: () => undefined,
    })
  })

  it('should define type of param passed to queryFunctionContext with initialPageParam for fetchInfiniteQuery', () => {
    const queryClient = new QueryClient()
    // oxlint-disable-next-line eslint-js/no-restricted-syntax -- grandfathered direct test
    queryClient.fetchInfiniteQuery({
      queryKey: createKey(),
      queryFn: ({ pageParam }) => {
        expectTypeOf(pageParam).toEqualTypeOf<number>()
      },
      getNextPageParam: () => undefined,
      initialPageParam: 1,
    })
  })

  it('should define type of param passed to queryFunctionContext with initialPageParam for infiniteQuery', () => {
    const queryClient = new QueryClient()
    queryClient.infiniteQuery({
      queryKey: ['key'],
      queryFn: ({ pageParam }) => {
        expectTypeOf(pageParam).toEqualTypeOf<number>()
        return Promise.resolve(pageParam)
      },
      getNextPageParam: () => undefined,
      initialPageParam: 1,
    })
  })

  it('should define type of param passed to queryFunctionContext with initialPageParam for prefetchInfiniteQuery', () => {
    const queryClient = new QueryClient()
    // oxlint-disable-next-line eslint-js/no-restricted-syntax -- grandfathered direct test
    queryClient.prefetchInfiniteQuery({
      queryKey: createKey(),
      queryFn: ({ pageParam }) => {
        expectTypeOf(pageParam).toEqualTypeOf<number>()
      },
      getNextPageParam: () => undefined,
      initialPageParam: 1,
    })
  })
})

describe('select', () => {
  it('should still return paginated data if no select result', () => {
    const infiniteQuery = useInfiniteQuery({
      queryKey: createKey(),
      queryFn: ({ pageParam }) => {
        return pageParam * 5
      },
      initialPageParam: 1,
      getNextPageParam: () => undefined,
    })

    expectTypeOf(infiniteQuery.data).toEqualTypeOf<
      InfiniteData<number, number> | undefined
    >()
  })

  it('should keep never when provided as the result type', () => {
    const { data } = useInfiniteQuery<number, Error, never>({
      queryKey: createKey(),
      queryFn: () => 1,
      initialPageParam: 0,
      getNextPageParam: () => undefined,
      select: () => {
        throw new Error('No result')
      },
    })

    expectTypeOf(data).toEqualTypeOf<undefined>()
  })

  it('should preserve an explicit generic select result', () => {
    function useSelected<T>(select: (data: InfiniteData<number, number>) => T) {
      return useInfiniteQuery<number, Error, T, ReadonlyArray<string>, number>({
        queryKey: ['items'],
        queryFn: () => 1,
        initialPageParam: 0,
        getNextPageParam: () => undefined,
        select,
      })
    }

    expectTypeOf(useSelected((data) => data.pages).data).toEqualTypeOf<
      Array<number> | undefined
    >()
  })

  it('should preserve page params returned by select', () => {
    const { data } = useInfiniteQuery({
      queryKey: createKey(),
      queryFn: () => 1,
      initialPageParam: 0,
      getNextPageParam: () => undefined,
      select: ({ pages, pageParams }) => ({
        pages,
        pageParams: pageParams.map(String),
      }),
    })

    expectTypeOf(data).toEqualTypeOf<InfiniteData<number, string> | undefined>()
  })

  it('should be able to transform data to arbitrary result', () => {
    const infiniteQuery = useInfiniteQuery({
      queryKey: createKey(),
      queryFn: ({ pageParam }) => {
        return pageParam * 5
      },
      initialPageParam: 1,
      getNextPageParam: () => undefined,
      select: (data) => {
        expectTypeOf(data).toEqualTypeOf<InfiniteData<number, number>>()
        return 'selected' as const
      },
    })

    expectTypeOf(infiniteQuery.data).toEqualTypeOf<'selected' | undefined>()
  })
})

describe('getNextPageParam / getPreviousPageParam', () => {
  it('should get typed params', () => {
    const infiniteQuery = useInfiniteQuery({
      queryKey: createKey(),
      queryFn: ({ pageParam }) => {
        return String(pageParam)
      },
      initialPageParam: 1,
      getNextPageParam: (lastPage, allPages, lastPageParam, allPageParams) => {
        expectTypeOf(lastPage).toEqualTypeOf<string>()
        expectTypeOf(allPages).toEqualTypeOf<Array<string>>()
        expectTypeOf(lastPageParam).toEqualTypeOf<number>()
        expectTypeOf(allPageParams).toEqualTypeOf<Array<number>>()
        return undefined
      },
      getPreviousPageParam: (
        firstPage,
        allPages,
        firstPageParam,
        allPageParams,
      ) => {
        expectTypeOf(firstPage).toEqualTypeOf<string>()
        expectTypeOf(allPages).toEqualTypeOf<Array<string>>()
        expectTypeOf(firstPageParam).toEqualTypeOf<number>()
        expectTypeOf(allPageParams).toEqualTypeOf<Array<number>>()
        return undefined
      },
    })

    expectTypeOf(infiniteQuery.data).toEqualTypeOf<
      InfiniteData<string, number> | undefined
    >()
  })
})

describe('error booleans', () => {
  it('should not be permanently `false`', () => {
    const {
      isFetchNextPageError,
      isFetchPreviousPageError,
      isLoadingError,
      isRefetchError,
    } = useInfiniteQuery({
      queryKey: createKey(),
      queryFn: ({ pageParam }) => {
        return pageParam * 5
      },
      initialPageParam: 1,
      getNextPageParam: () => undefined,
    })

    expectTypeOf(isFetchNextPageError).toEqualTypeOf<boolean>()
    expectTypeOf(isFetchPreviousPageError).toEqualTypeOf<boolean>()
    expectTypeOf(isLoadingError).toEqualTypeOf<boolean>()
    expectTypeOf(isRefetchError).toEqualTypeOf<boolean>()
  })
})

describe('UseInfiniteQueryOptions', () => {
  it('should default TData to InfiniteData<TQueryFnData>', () => {
    const options: UseInfiniteQueryOptions<number, Error> = {
      queryKey: createKey(),
      queryFn: () => 5,
      initialPageParam: 1,
      getNextPageParam: () => undefined,
    }
    const infiniteQuery = useInfiniteQuery(options)

    expectTypeOf(infiniteQuery.data).toEqualTypeOf<
      InfiniteData<number, unknown> | undefined
    >()
  })
})
