import {
  CancelledError,
  InfiniteQueryObserver,
  QueryClient,
  QueryObserver,
  defaultQueryFn,
  noop,
  skipToken,
  streamedQuery,
} from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  InfiniteData,
  InfiniteQueryObserverResult,
  QueryCache,
  QueryFunction,
  QueryKey,
} from '@tanstack/query-core'

describe('InfiniteQueryBehavior', () => {
  let queryClient: QueryClient
  let queryCache: QueryCache

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
    queryCache = queryClient.getQueryCache()
    queryClient.mount()
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('should throw an error if the queryFn is not defined', async () => {
    const key = createKey()

    const observer = new InfiniteQueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      retry: false,
      initialPageParam: 1,
      getNextPageParam: () => 2,
    })

    let observerResult:
      | InfiniteQueryObserverResult<unknown, unknown>
      | undefined

    const unsubscribe = observer.subscribe((result) => {
      observerResult = result
    })
    await vi.advanceTimersByTimeAsync(0)
    const query = queryCache.find({ queryKey: key })!
    expect(observerResult).toMatchObject({
      isError: true,
      error: new Error(`Missing queryFn: '${query.queryHash}'`),
    })

    unsubscribe()
  })

  it('should apply the maxPages option to limit the number of pages', async () => {
    const key = createKey()
    let abortSignal: AbortSignal | null = null

    const queryFnSpy = vi
      .fn<QueryFunction<number, QueryKey, number>>()
      .mockImplementation(({ pageParam, signal }) => {
        abortSignal = signal
        return pageParam
      })

    const observer = new InfiniteQueryObserver(queryClient, {
      queryKey: key,
      queryFn: queryFnSpy,
      getNextPageParam: (lastPage) => lastPage + 1,
      getPreviousPageParam: (firstPage) => firstPage - 1,
      maxPages: 2,
      initialPageParam: 1,
    })

    let observerResult:
      | InfiniteQueryObserverResult<unknown, unknown>
      | undefined

    const unsubscribe = observer.subscribe((result) => {
      observerResult = result
    })

    // Wait for the first page to be fetched
    await vi.advanceTimersByTimeAsync(0)
    expect(observerResult).toMatchObject({
      isFetching: false,
      data: { pages: [1], pageParams: [1] },
    })

    expect(queryFnSpy).toHaveBeenNthCalledWith(1, {
      queryKey: key,
      client: expect.toSatisfy((client) => client === queryClient),
      pageParam: 1,
      meta: undefined,
      signal: abortSignal,
    })

    queryFnSpy.mockClear()

    // Fetch the second page
    await observer.fetchNextPage()
    expect(queryFnSpy).toHaveBeenNthCalledWith(1, {
      queryKey: key,
      client: expect.toSatisfy((client) => client === queryClient),
      pageParam: 2,
      meta: undefined,
      signal: abortSignal,
    })

    expect(observerResult).toMatchObject({
      isFetching: false,
      data: { pages: [1, 2], pageParams: [1, 2] },
    })

    queryFnSpy.mockClear()

    // Fetch the page before the first page
    await observer.fetchPreviousPage()
    expect(queryFnSpy).toHaveBeenNthCalledWith(1, {
      queryKey: key,
      client: expect.toSatisfy((client) => client === queryClient),
      pageParam: 0,
      meta: undefined,
      signal: abortSignal,
    })

    // Only first two pages should be in the data
    expect(observerResult).toMatchObject({
      isFetching: false,
      data: { pages: [0, 1], pageParams: [0, 1] },
    })

    queryFnSpy.mockClear()

    // Fetch the page before
    await observer.fetchPreviousPage()
    expect(queryFnSpy).toHaveBeenNthCalledWith(1, {
      queryKey: key,
      client: expect.toSatisfy((client) => client === queryClient),
      pageParam: -1,
      meta: undefined,
      signal: abortSignal,
    })

    expect(observerResult).toMatchObject({
      isFetching: false,
      data: { pages: [-1, 0], pageParams: [-1, 0] },
    })

    queryFnSpy.mockClear()

    // Fetch the page after
    await observer.fetchNextPage()
    expect(queryFnSpy).toHaveBeenNthCalledWith(1, {
      queryKey: key,
      client: expect.toSatisfy((client) => client === queryClient),
      pageParam: 1,
      meta: undefined,
      signal: abortSignal,
    })

    expect(observerResult).toMatchObject({
      isFetching: false,
      data: { pages: [0, 1] },
    })

    queryFnSpy.mockClear()

    // Refetch the infinite query
    await observer.refetch()

    // Only 2 pages should refetch
    expect(queryFnSpy).toHaveBeenCalledTimes(2)

    expect(queryFnSpy).toHaveBeenNthCalledWith(1, {
      queryKey: key,
      client: expect.toSatisfy((client) => client === queryClient),
      pageParam: 0,
      meta: undefined,
      signal: abortSignal,
    })

    expect(queryFnSpy).toHaveBeenNthCalledWith(2, {
      queryKey: key,
      client: expect.toSatisfy((client) => client === queryClient),
      pageParam: 1,
      meta: undefined,
      signal: abortSignal,
    })

    unsubscribe()
  })

  it.each([
    { maxPages: 0, afterNext: [1, 2, 3, 4], afterPrevious: [0, 1, 2, 3] },
    { maxPages: 2, afterNext: [3, 4], afterPrevious: [0, 1] },
  ])(
    'should apply maxPages: $maxPages when three pages are already cached',
    async ({ maxPages, afterNext, afterPrevious }) => {
      const key = createKey()
      const cachedData = { pages: [1, 2, 3], pageParams: [1, 2, 3] }
      const observer = new InfiniteQueryObserver<number>(queryClient, {
        queryKey: key,
        queryFn: ({ pageParam }) => pageParam as number,
        getNextPageParam: (lastPage) => lastPage + 1,
        getPreviousPageParam: (firstPage) => firstPage - 1,
        maxPages,
        initialPageParam: 1,
      })

      queryClient.setQueryData(key, cachedData)
      await observer.fetchNextPage()
      expect(queryClient.getQueryData(key)).toStrictEqual({
        pages: afterNext,
        pageParams: afterNext,
      })

      queryClient.setQueryData(key, cachedData)
      await observer.fetchPreviousPage()
      expect(queryClient.getQueryData(key)).toStrictEqual({
        pages: afterPrevious,
        pageParams: afterPrevious,
      })
    },
  )

  it('should support query cancellation', async () => {
    const key = createKey()
    let abortSignal: AbortSignal | null = null

    const queryFnSpy = vi
      .fn<QueryFunction<number, QueryKey, number>>()
      .mockImplementation(({ pageParam, signal }) => {
        abortSignal = signal
        sleep(10)
        return pageParam
      })

    const observer = new InfiniteQueryObserver(queryClient, {
      queryKey: key,
      queryFn: queryFnSpy,
      getNextPageParam: (lastPage) => lastPage + 1,
      getPreviousPageParam: (firstPage) => firstPage - 1,
      initialPageParam: 1,
    })

    let observerResult:
      | InfiniteQueryObserverResult<unknown, unknown>
      | undefined

    const unsubscribe = observer.subscribe((result) => {
      observerResult = result
    })

    const query = observer.getCurrentQuery()
    query.cancel()

    // Wait for the first page to be cancelled
    await vi.advanceTimersByTimeAsync(0)
    expect(observerResult).toMatchObject({
      isFetching: false,
      isError: true,
      error: new CancelledError(),
      data: undefined,
    })

    expect(queryFnSpy).toHaveBeenCalledTimes(1)

    expect(queryFnSpy).toHaveBeenNthCalledWith(1, {
      queryKey: key,
      client: expect.toSatisfy((client) => client === queryClient),
      pageParam: 1,
      meta: undefined,
      signal: abortSignal,
    })

    unsubscribe()
  })

  it('should not refetch pages if the query is cancelled', async () => {
    const key = createKey()
    let abortSignal: AbortSignal | null = null

    let queryFnSpy = vi
      .fn<QueryFunction<number, QueryKey, number>>()
      .mockImplementation(({ pageParam, signal }) => {
        abortSignal = signal
        return pageParam
      })

    const observer = new InfiniteQueryObserver(queryClient, {
      queryKey: key,
      queryFn: queryFnSpy,
      getNextPageParam: (lastPage) => lastPage + 1,
      getPreviousPageParam: (firstPage) => firstPage - 1,
      initialPageParam: 1,
    })

    let observerResult:
      | InfiniteQueryObserverResult<unknown, unknown>
      | undefined

    const unsubscribe = observer.subscribe((result) => {
      observerResult = result
    })

    // Wait for the first page to be fetched
    await vi.advanceTimersByTimeAsync(0)
    expect(observerResult).toMatchObject({
      isFetching: false,
      data: { pages: [1], pageParams: [1] },
    })

    queryFnSpy.mockClear()

    // Fetch the second page
    await observer.fetchNextPage()
    expect(observerResult).toMatchObject({
      isFetching: false,
      data: { pages: [1, 2], pageParams: [1, 2] },
    })

    expect(queryFnSpy).toHaveBeenCalledTimes(1)

    expect(queryFnSpy).toHaveBeenNthCalledWith(1, {
      queryKey: key,
      client: expect.toSatisfy((client) => client === queryClient),
      pageParam: 2,
      meta: undefined,
      signal: abortSignal,
    })

    queryFnSpy = vi
      .fn<QueryFunction<number, QueryKey, number>>()
      .mockImplementation(({ pageParam = 1, signal }) => {
        abortSignal = signal
        sleep(10)
        return pageParam
      })

    // Refetch the query
    observer.refetch()
    expect(observerResult).toMatchObject({
      isFetching: true,
      isError: false,
    })

    // Cancel the query
    const query = observer.getCurrentQuery()
    await query.cancel()
    vi.advanceTimersByTime(10)
    expect(observerResult).toMatchObject({
      isFetching: false,
      isError: true,
      error: new CancelledError(),
      data: { pages: [1, 2], pageParams: [1, 2] },
    })

    // Pages should not have been fetched
    expect(queryFnSpy).toHaveBeenCalledTimes(0)

    unsubscribe()
  })

  it('should surface the abort reason when cancellation happens between refetched pages', async () => {
    const key = createKey()
    let signal: AbortSignal | undefined
    let pagesError: unknown
    const queryFn = vi
      .fn<QueryFunction<number, QueryKey, number>>()
      .mockImplementation((context) => {
        signal = context.signal
        void queryClient.cancelQueries({ queryKey: key })

        return context.pageParam
      })
    // oxlint-disable-next-line vitest/require-mock-type-parameters -- the persister receives an argument-less fetch function at runtime, which 'QueryPersister' cannot express
    const persister = vi.fn().mockImplementation(async (fetchPages) => {
      try {
        return await fetchPages()
      } catch (error) {
        pagesError = error
        throw error
      }
    })

    queryClient.setQueryData(key, { pages: [1, 2], pageParams: [1, 2] })
    await queryClient.infiniteQuery({
      queryKey: key,
      queryFn,
      persister,
      initialPageParam: 1,
      getNextPageParam: (lastPage) => lastPage + 1,
      staleTime: 0,
    })

    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(signal?.aborted).toBe(true)
    expect(pagesError).toBe(signal?.reason)
  })

  it('should stop fetching pages after a cancellation when no page reads the signal', async () => {
    const key = createKey()
    queryClient.setQueryData(key, { pages: [1, 2, 3], pageParams: [1, 2, 3] })
    const queryFn = vi
      .fn<QueryFunction<number, QueryKey, number>>()
      .mockImplementation(({ pageParam }) => sleep(10).then(() => pageParam))

    void queryClient
      .infiniteQuery({
        queryKey: key,
        queryFn,
        initialPageParam: 1,
        getNextPageParam: (lastPage) => lastPage + 1,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(15)
    expect(queryFn).toHaveBeenCalledTimes(2)

    await queryClient.cancelQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(100)
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('should load all pages when the persister has already returned restored data', async () => {
    const key = createKey()
    let refreshed: Promise<unknown> | undefined

    void queryClient.infiniteQuery({
      queryKey: key,
      queryFn: ({ pageParam }: { pageParam: number }) =>
        sleep(10).then(() => pageParam),
      // oxlint-disable-next-line typescript/no-explicit-any -- the persister receives an argument-less fetch function at runtime, which 'QueryPersister' cannot express
      persister: (fetchPages: any) => {
        refreshed = fetchPages()
        return { pages: [-1], pageParams: [0] }
      },
      initialPageParam: 0,
      getNextPageParam: (_lastPage: unknown, _pages: unknown, param: number) =>
        param + 1,
      pages: 3,
      // oxlint-disable-next-line typescript/no-explicit-any -- see 'persister'
    } as any)
    await vi.advanceTimersByTimeAsync(50)

    await expect(refreshed).resolves.toStrictEqual({
      pages: [0, 1, 2],
      pageParams: [0, 1, 2],
    })
  })

  it('should stop a streamed page after a cancellation when the stream ignores the signal', async () => {
    const key = createKey()
    void queryClient
      .infiniteQuery({
        queryKey: key,
        queryFn: streamedQuery<number, any>({
          streamFn: async function* () {
            for (let chunk = 0; chunk < 5; chunk++) {
              await sleep(10)
              yield chunk
            }
          },
          initialValue: { pages: [], pageParams: [] },
          reducer: ({ pages }, chunk) => ({
            pages: [...pages, chunk],
            pageParams: [],
          }),
        }) as QueryFunction<any, QueryKey, number>,
        initialPageParam: 1,
        getNextPageParam: () => undefined,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(25)
    await queryClient.cancelQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(100)

    expect(queryClient.getQueryData(key)).toMatchObject({ pages: [0, 1] })
  })

  it('should keep the loaded pages when a retry follows a failing persister', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<QueryFunction<number, QueryKey, number>>()
      .mockImplementation(({ pageParam }) => pageParam)
    let shouldFail = false
    const observer = new InfiniteQueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      // oxlint-disable-next-line typescript/no-explicit-any -- the persister receives an argument-less fetch function at runtime, which 'QueryPersister' cannot express
      persister: async (fetchPages: any) => {
        const data = await fetchPages()
        if (shouldFail) {
          shouldFail = false
          throw new Error('storage is full')
        }
        return data
      },
      initialPageParam: 1,
      getNextPageParam: (lastPage) => lastPage + 1,
      retry: 1,
      retryDelay: 10,
    })
    const unsubscribe = observer.subscribe(noop)
    await vi.advanceTimersByTimeAsync(0)

    shouldFail = true
    void observer.fetchNextPage()
    await vi.advanceTimersByTimeAsync(10)
    expect(observer.getCurrentResult().data?.pages).toStrictEqual([1, 2])

    shouldFail = true
    void observer.refetch()
    await vi.advanceTimersByTimeAsync(10)
    expect(observer.getCurrentResult().data?.pages).toStrictEqual([1, 2])
    expect(queryFn).toHaveBeenCalledTimes(4)

    unsubscribe()
  })

  it.each([
    ['with skipToken', skipToken],
    ['with another queryFn', () => 'not a page'],
  ] as const)(
    'should retry a page with the options of the fetch when a QueryObserver %s mounts',
    async (_, observerQueryFn) => {
      const key = createKey()
      const queryFn = vi
        .fn<QueryFunction<string, QueryKey, number>>()
        .mockRejectedValueOnce(new Error('page failed'))
        .mockImplementation(({ pageParam, meta }) =>
          Promise.resolve(`page ${pageParam} ${meta?.source}`),
        )
      const promise = queryClient.infiniteQuery({
        queryKey: key,
        queryFn,
        initialPageParam: 1,
        getNextPageParam: () => undefined,
        meta: { source: 'infinite' },
        retry: 1,
        retryDelay: 10,
      })
      await vi.advanceTimersByTimeAsync(5)

      const observer = new QueryObserver<unknown>(queryClient, {
        queryKey: key,
        queryFn: observerQueryFn,
        enabled: false,
      })
      const unsubscribe = observer.subscribe(noop)
      await vi.advanceTimersByTimeAsync(5)

      await expect(promise).resolves.toStrictEqual({
        pages: ['page 1 infinite'],
        pageParams: [1],
      })
      expect(queryFn).toHaveBeenCalledTimes(2)

      unsubscribe()
    },
  )

  it('should allow page parameters to be passed to URLSearchParams', async () => {
    const data = await queryClient.infiniteQuery({
      queryKey: createKey(),
      queryFn: ({ client, queryKey, meta, signal, ...params }) =>
        new URLSearchParams(params).toString(),
      initialPageParam: 'cursor',
      getNextPageParam: () => undefined,
    })

    expect(data.pages).toStrictEqual(['pageParam=cursor'])
  })

  it('should not enter an infinite loop when a page errors while retry is on #8046', async () => {
    let errorCount = 0
    const key = createKey()

    interface TestResponse {
      data: Array<{ id: string }>
      nextToken?: number
    }

    const fakeData = [
      { data: [{ id: 'item-1' }], nextToken: 1 },
      { data: [{ id: 'item-2' }], nextToken: 2 },
      { data: [{ id: 'item-3' }], nextToken: 3 },
      { data: [{ id: 'item-4' }] },
    ]

    const fetchData = async ({ nextToken = 0 }: { nextToken?: number }) =>
      new Promise<TestResponse>((resolve, reject) => {
        setTimeout(() => {
          if (nextToken == 2 && errorCount < 3) {
            errorCount += 1
            reject({ statusCode: 429 })
            return
          }
          resolve(fakeData[nextToken] as TestResponse)
        }, 10)
      })

    const observer = new InfiniteQueryObserver<
      TestResponse,
      Error,
      InfiniteData<TestResponse>,
      typeof key,
      number
    >(queryClient, {
      retry: 5,
      staleTime: 0,
      retryDelay: 10,

      queryKey: key,
      initialPageParam: 1,
      getNextPageParam: (lastPage) => lastPage.nextToken,
      queryFn: ({ pageParam }) => fetchData({ nextToken: pageParam }),
    })

    // Fetch Page 1
    const fetchPage1Promise = observer.fetchNextPage()
    await vi.advanceTimersByTimeAsync(10)
    const page1Data = await fetchPage1Promise
    expect(page1Data.data?.pageParams).toStrictEqual([1])

    // Fetch Page 2, as per the queryFn, this will reject 2 times then resolves
    const fetchPage2Promise = observer.fetchNextPage()
    await vi.advanceTimersByTimeAsync(70)
    const page2Data = await fetchPage2Promise
    expect(page2Data.data?.pageParams).toStrictEqual([1, 2])

    // Fetch Page 3
    const fetchPage3Promise = observer.fetchNextPage()
    await vi.advanceTimersByTimeAsync(10)
    const page3Data = await fetchPage3Promise
    expect(page3Data.data?.pageParams).toStrictEqual([1, 2, 3])

    // Now the real deal; re-fetching this query **should not** stamp into an
    // infinite loop where the retryer every time restarts from page 1
    // once it reaches the page where it errors.
    // For this to work, we'd need to reset the error count so we actually retry
    errorCount = 0
    const reFetchPromise = observer.fetchNextPage()
    await vi.advanceTimersByTimeAsync(10)
    const reFetchedData = await reFetchPromise
    expect(reFetchedData.data?.pageParams).toStrictEqual([1, 2, 3])
  })

  it('should fetch even if initialPageParam is null', async () => {
    const key = createKey()

    const observer = new InfiniteQueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      getNextPageParam: () => null,
      initialPageParam: null,
    })

    let observerResult:
      | InfiniteQueryObserverResult<unknown, unknown>
      | undefined

    const unsubscribe = observer.subscribe((result) => {
      observerResult = result
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(observerResult).toMatchObject({
      isFetching: false,
      data: { pages: ['data'], pageParams: [null] },
    })

    unsubscribe()
  })

  it('should preserve a null first page parameter when refetching', async () => {
    const key = createKey()
    const pageParams: Array<unknown> = []
    const queryFn = ({ pageParam }: { pageParam: unknown }) => {
      pageParams.push(pageParam)
      return String(pageParam)
    }

    await queryClient.infiniteQuery({
      queryKey: key,
      queryFn,
      initialPageParam: null,
      getNextPageParam: () => undefined,
    })
    await queryClient.infiniteQuery({
      queryKey: key,
      queryFn,
      initialPageParam: 'replacement',
      getNextPageParam: () => undefined,
    })

    expect(pageParams).toStrictEqual([null, null])
  })

  it('should not fetch next page when getNextPageParam returns null', async () => {
    const key = createKey()

    const observer = new InfiniteQueryObserver(queryClient, {
      queryKey: key,
      queryFn: ({ pageParam }) => sleep(0).then(() => pageParam),
      getNextPageParam: (lastPage) => (lastPage === 1 ? null : lastPage + 1),
      initialPageParam: 1,
    })

    let observerResult:
      | InfiniteQueryObserverResult<InfiniteData<number, unknown>, Error>
      | undefined

    const unsubscribe = observer.subscribe((result) => {
      observerResult = result
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(observerResult).toMatchObject({
      isFetching: false,
      data: { pages: [1], pageParams: [1] },
    })

    await observer.fetchNextPage()
    expect(observerResult).toMatchObject({
      isFetching: false,
      data: { pages: [1], pageParams: [1] },
    })

    unsubscribe()
  })

  it('should use persister when provided', async () => {
    const key = createKey()

    // oxlint-disable-next-line vitest/require-mock-type-parameters -- the persister receives an argument-less fetch function at runtime, which 'QueryPersister' cannot express
    const persisterSpy = vi.fn().mockImplementation(async (fn) => {
      return await fn()
    })

    const observer = new InfiniteQueryObserver(queryClient, {
      queryKey: key,
      queryFn: ({ pageParam }) => sleep(0).then(() => pageParam),
      getNextPageParam: (lastPage) => lastPage + 1,
      initialPageParam: 1,
      persister: persisterSpy,
    })

    const unsubscribe = observer.subscribe(() => {})
    await vi.advanceTimersByTimeAsync(0)
    expect(persisterSpy).toHaveBeenCalledTimes(1)

    unsubscribe()
  })

  it('should apply the pages of a persister with the `dataUpdatedAt` it sets', async () => {
    const key = createKey()
    const dataUpdatedAt = Date.now() - 1000

    const restore = async (
      fn: () => Promise<unknown>,
      _context: unknown,
      _query: unknown,
      setDataUpdatedAt: (dataUpdatedAt: number) => void,
    ) => {
      setDataUpdatedAt(dataUpdatedAt)
      return await fn()
    }
    // oxlint-disable-next-line vitest/require-mock-type-parameters -- the persister receives an argument-less fetch function at runtime, which 'QueryPersister' cannot express
    const persister = vi.fn().mockImplementation(restore)

    const observer = new InfiniteQueryObserver(queryClient, {
      queryKey: key,
      queryFn: ({ pageParam }) => sleep(0).then(() => pageParam),
      getNextPageParam: (lastPage) => lastPage + 1,
      initialPageParam: 1,
      persister,
    })

    const unsubscribe = observer.subscribe(() => {})
    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult()).toMatchObject({
      data: { pages: [1], pageParams: [1] },
      dataUpdatedAt,
    })

    unsubscribe()
  })
})
