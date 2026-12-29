import { text } from 'node:stream/consumers'
import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
  noop,
  useInfiniteQuery,
  useIsFetching,
  useMutation,
  useMutationState,
  useQueries,
  useQuery,
  useSuspenseQueries,
  useSuspenseQuery,
} from '@tanstack/react-query'
import * as React from 'react'
import { renderToString } from 'react-dom/server'
import { prerenderToNodeStream } from 'react-dom/static.node'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { renderOnServer } from './ssrUtils'
import { setIsServer } from './utils'

describe('Server Side Rendering', () => {
  let restoreIsServer: () => void
  let queryCache: QueryCache
  let queryClient: QueryClient

  beforeAll(() => {
    restoreIsServer = setIsServer(true)
  })

  beforeEach(() => {
    vi.useFakeTimers()
    queryCache = new QueryCache()
    queryClient = new QueryClient({ queryCache })
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  afterAll(() => {
    restoreIsServer()
  })

  it('should not trigger fetch', () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )

    function Page() {
      const query = useQuery({ queryKey: key, queryFn })

      const content = `status ${query.status}`

      return (
        <div>
          <div>{content}</div>
        </div>
      )
    }

    const markup = renderToString(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )

    expect(markup).toContain('status pending')
    expect(queryFn).toHaveBeenCalledTimes(0)
  })

  it('should add prefetched data to cache', async () => {
    const key = createKey()

    const promise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
    })
    await vi.advanceTimersByTimeAsync(10)

    const data = await promise

    expect(data).toBe('data')
    expect(queryCache.find({ queryKey: key })?.state.data).toBe('data')
  })

  it('should return existing data from the cache', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )

    function Page() {
      const query = useQuery({ queryKey: key, queryFn })

      const content = `status ${query.status}`

      return (
        <div>
          <div>{content}</div>
        </div>
      )
    }

    void queryClient.query({ queryKey: key, queryFn }).catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const markup = renderToString(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )

    expect(markup).toContain('status success')
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should add initialData to the cache', () => {
    const key = createKey()

    function Page() {
      const [page, setPage] = React.useState(1)
      const { data } = useQuery({
        queryKey: [key, page],
        queryFn: () => sleep(10).then(() => page),
        initialData: 1,
      })

      return (
        <div>
          <h1 data-testid="title">{data}</h1>
          <button onClick={() => setPage(page + 1)}>next</button>
        </div>
      )
    }

    renderToString(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )

    const keys = queryCache.getAll().map((query) => query.queryKey)

    expect(keys).toStrictEqual([[key, 1]])
  })

  it('should return the correct state from useInfiniteQuery', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'page 1'),
    )

    function Page() {
      const query = useInfiniteQuery({
        queryKey: key,
        queryFn,
        getNextPageParam: () => undefined,
        initialPageParam: 0,
      })
      return (
        <ul>
          {query.data?.pages.map((page) => (
            <li key={page}>{page}</li>
          ))}
        </ul>
      )
    }

    void queryClient
      .infiniteQuery({
        queryKey: key,
        queryFn,
        getNextPageParam: () => undefined,
        initialPageParam: 0,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const markup = renderToString(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )

    expect(markup).toContain('page 1')
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should return 0 from useIsFetching after prefetch completes', async () => {
    const key = createKey()
    const queryFn = () => sleep(10).then(() => 'data')

    function Page() {
      const { data } = useQuery({ queryKey: key, queryFn })
      const isFetching = useIsFetching()

      return (
        <div>
          <div>{data}</div>
          <div>{`isFetching: ${isFetching}`}</div>
        </div>
      )
    }

    void queryClient.query({ queryKey: key, queryFn }).catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const markup = renderToString(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )

    expect(markup).toContain('data')
    expect(markup).toContain('isFetching: 0')
  })

  it('should return existing data from the cache with useQueries', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const queryFn1 = () => sleep(10).then(() => 'data1')
    const queryFn2 = () => sleep(10).then(() => 'data2')

    function Page() {
      const queries = useQueries({
        queries: [
          { queryKey: key1, queryFn: queryFn1 },
          { queryKey: key2, queryFn: queryFn2 },
        ],
      })

      return (
        <div>
          <div>{`status1: ${queries[0].status}`}</div>
          <div>{`status2: ${queries[1].status}`}</div>
          <div>{`data1: ${queries[0].data}`}</div>
          <div>{`data2: ${queries[1].data}`}</div>
        </div>
      )
    }

    void queryClient.query({ queryKey: key1, queryFn: queryFn1 }).catch(noop)
    void queryClient.query({ queryKey: key2, queryFn: queryFn2 }).catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const markup = renderToString(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )

    expect(markup).toContain('status1: success')
    expect(markup).toContain('status2: success')
    expect(markup).toContain('data1: data1')
    expect(markup).toContain('data2: data2')
  })

  it('should return idle status from useMutation', () => {
    function Page() {
      const mutation = useMutation({
        mutationFn: () => sleep(10).then(() => 'data'),
      })

      return <div>{`status: ${mutation.status}`}</div>
    }

    const markup = renderToString(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )

    expect(markup).toContain('status: idle')
  })

  it('should return empty array from useMutationState', () => {
    function Page() {
      const mutationState = useMutationState()

      return <div>{`mutationState: ${mutationState.length}`}</div>
    }

    const markup = renderToString(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )

    expect(markup).toContain('mutationState: 0')
  })

  describe('Suspense queries', () => {
    it('should wait for every query in a component', async () => {
      const key = createKey()

      function Parallel() {
        const [first, second] = useSuspenseQueries({
          queries: [
            {
              queryKey: [key, 'fast'],
              queryFn: () => sleep(10).then(() => 'fast'),
            },
            {
              queryKey: [key, 'slow'],
              queryFn: () => sleep(20).then(() => 'slow'),
            },
          ],
        })
        return <p>{`parallel: ${first.data},${second.data}`}</p>
      }

      function Dependent() {
        const first = useSuspenseQuery({
          queryKey: [key, 'first'],
          queryFn: () => sleep(10).then(() => 'first'),
        })
        const second = useSuspenseQuery({
          queryKey: [key, 'second', first.data],
          queryFn: () => sleep(10).then(() => 'second'),
        })
        return <p>{`dependent: ${first.data},${second.data}`}</p>
      }

      const page = await renderOnServer(() => (
        <>
          <Parallel />
          <Dependent />
        </>
      ))

      expect(page.container.innerHTML).toBe(
        '<p>parallel: fast,slow</p><p>dependent: first,second</p>',
      )
    })

    // The ids change from the placeholder to the real ones while React waits for the title
    function useIds(
      key: ReadonlyArray<string>,
      placeholder: Array<number>,
      ids: Array<number>,
    ) {
      return useSuspenseQuery({
        queryKey: [key, 'ids'],
        placeholderData: placeholder,
        queryFn: () => sleep(10).then(() => ids),
      }).data
    }

    it('should read the next promise when a list of queries gets shorter', async () => {
      const key = createKey()
      const title = sleep(20).then(() => 'Posts')

      function Posts() {
        const ids = useIds(key, [1, 2], [1])
        const posts = useSuspenseQueries({
          queries: ids.map((id) => ({
            queryKey: [key, 'post', id],
            queryFn: () => `post ${id}`,
            initialData: `post ${id}`,
          })),
        })
        const heading = React.use(title)
        return <p>{`${heading}: ${posts.map((post) => post.data).join()}`}</p>
      }

      const page = await renderOnServer(() => <Posts />)

      expect(page.container.innerHTML).toBe('<p>Posts: post 1</p>')
    })

    it('should wait for a query that is added to a list', async () => {
      const key = createKey()
      const title = sleep(20).then(() => 'Posts')

      function Posts() {
        const ids = useIds(key, [1], [1, 2])
        const posts = useSuspenseQueries({
          queries: ids.map((id) => ({
            queryKey: [key, 'post', id],
            queryFn: () => sleep(10).then(() => `post ${id}`),
          })),
        })
        const heading = React.use(title)
        return <p>{`${heading}: ${posts.map((post) => post.data).join()}`}</p>
      }

      const page = await renderOnServer(() => <Posts />, {
        beforeRender: (client) =>
          client.setQueryData([key, 'post', 1], 'post 1'),
      })

      expect(page.container.innerHTML).toBe('<p>Posts: post 1,post 2</p>')
    })

    it('should wait for the new query when the key changes', async () => {
      const key = createKey()
      const title = sleep(20).then(() => 'Post')

      function Post() {
        const [id] = useIds(key, [1], [2])
        const { data } = useSuspenseQuery({
          queryKey: [key, 'post', id],
          queryFn: () => sleep(10).then(() => `post ${id}`),
        })
        const heading = React.use(title)
        return <p>{`${heading}: ${data}`}</p>
      }

      const page = await renderOnServer(() => <Post />, {
        beforeRender: (client) =>
          client.setQueryData([key, 'post', 1], 'post 1'),
      })

      expect(page.container.innerHTML).toBe('<p>Post: post 2</p>')
    })
  })

  it('should wait for the data of every useSuspenseQuery hook in a component', async () => {
    const key = createKey()

    function Page() {
      const first = useSuspenseQuery({
        queryKey: [key, 1],
        queryFn: () => sleep(10).then(() => 'first'),
      })
      const second = useSuspenseQuery({
        queryKey: [key, 2],
        queryFn: () => sleep(20).then(() => 'second'),
      })

      return <div>{`data: ${first.data}, ${second.data}`}</div>
    }

    const result = prerenderToNodeStream(
      <QueryClientProvider client={queryClient}>
        <React.Suspense fallback="loading">
          <Page />
        </React.Suspense>
      </QueryClientProvider>,
    )
    await vi.advanceTimersByTimeAsync(50)
    const { prelude } = await result

    await expect(text(prelude)).resolves.toContain('data: first, second')
  })

  it('should wait for the next fetch of a suspended query when a fetch is cancelled', async () => {
    // React warns that the promise of the next fetch is a different one.
    const consoleMock = vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      const { data } = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => ({ id: 1 })),
      })

      return <div>{`data: ${data.id}`}</div>
    }

    const result = prerenderToNodeStream(
      <QueryClientProvider client={queryClient}>
        <React.Suspense fallback="loading">
          <Page />
        </React.Suspense>
      </QueryClientProvider>,
    )
    await vi.advanceTimersByTimeAsync(5)
    await queryClient.cancelQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(50)
    const { prelude } = await result

    await expect(text(prelude)).resolves.toContain('data: 1')

    consoleMock.mockRestore()
  })

  it('should wait for the data of every query of useSuspenseQueries', async () => {
    const key = createKey()

    function Page() {
      const [first, second] = useSuspenseQueries({
        queries: [
          {
            queryKey: [key, 1],
            queryFn: () => sleep(10).then(() => 'first'),
          },
          {
            queryKey: [key, 2],
            queryFn: () => sleep(20).then(() => 'second'),
          },
        ],
      })

      return <div>{`data: ${first.data}, ${second.data}`}</div>
    }

    const result = prerenderToNodeStream(
      <QueryClientProvider client={queryClient}>
        <React.Suspense fallback="loading">
          <Page />
        </React.Suspense>
      </QueryClientProvider>,
    )
    await vi.advanceTimersByTimeAsync(50)
    const { prelude } = await result

    await expect(text(prelude)).resolves.toContain('data: first, second')
  })
})
