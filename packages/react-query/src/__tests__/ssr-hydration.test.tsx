import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  HydrationBoundary,
  hydrate,
  noop,
  query,
  setQueryData,
  useQuery,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HydrateLate, renderOnServer } from './ssrUtils'
import type { QueryClient } from '@tanstack/react-query'

function fetchData<TData>(value: TData): Promise<TData> {
  return sleep(10).then(() => value)
}

function PrintStateComponent({ componentName, result }: any): any {
  return `${componentName} - status:${result.status} fetching:${result.isFetching} data:${result.data}`
}

describe('Server side rendering with de/rehydration', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should not mismatch on success', async () => {
    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)

    const fetchDataSuccess = vi.fn<typeof fetchData>(fetchData)
    const key = createKey()

    function SuccessComponent() {
      const result = useQuery({
        queryKey: key,
        queryFn: () => fetchDataSuccess('success!'),
      })
      return (
        <PrintStateComponent componentName="SuccessComponent" result={result} />
      )
    }

    const page = await renderOnServer(() => <SuccessComponent />, {
      beforeRender: hydrate,
      prefetch: (client) =>
        query(client, {
          queryKey: key,
          queryFn: () => fetchDataSuccess('success'),
        }),
    })

    const expectedMarkup =
      'SuccessComponent - status:success fetching:true data:success'

    expect(page.container.innerHTML).toBe(expectedMarkup)
    expect(fetchDataSuccess).toHaveBeenCalledTimes(1)

    await page.hydrate()

    page.expectCleanHydration()
    expect(consoleErrorMock).toHaveBeenCalledTimes(0)
    expect(fetchDataSuccess).toHaveBeenCalledTimes(2)
    expect(page.container.innerHTML).toBe(expectedMarkup)
  })

  it('should not mismatch on error', async () => {
    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)

    const fetchDataError = vi.fn<() => Promise<never>>(async () => {
      await sleep(10)
      throw new Error('fetchDataError')
    })
    const key = createKey()

    function ErrorComponent() {
      const result = useQuery({
        queryKey: key,
        queryFn: () => fetchDataError(),
        retry: false,
      })
      return (
        <PrintStateComponent componentName="ErrorComponent" result={result} />
      )
    }

    const page = await renderOnServer(() => <ErrorComponent />, {
      beforeRender: hydrate,
      prefetch: (client) =>
        query(client, { queryKey: key, queryFn: () => fetchDataError() }).catch(
          noop,
        ),
    })

    const expectedMarkup =
      'ErrorComponent - status:pending fetching:true data:undefined'

    expect(page.container.innerHTML).toBe(expectedMarkup)
    expect(fetchDataError).toHaveBeenCalledTimes(1)

    await page.hydrate()

    page.expectCleanHydration()
    expect(consoleErrorMock).toHaveBeenCalledTimes(0)
    expect(fetchDataError).toHaveBeenCalledTimes(2)
    expect(page.container.innerHTML).toBe(expectedMarkup)
    await vi.advanceTimersByTimeAsync(50)
    expect(fetchDataError).toHaveBeenCalledTimes(2)
    expect(page.container.innerHTML).toBe(
      'ErrorComponent - status:error fetching:false data:undefined',
    )
  })

  it('should not mismatch on queries that were not prefetched', async () => {
    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)

    const fetchDataSuccess = vi.fn<typeof fetchData>(fetchData)
    const key = createKey()

    function SuccessComponent() {
      const result = useQuery({
        queryKey: key,
        queryFn: () => fetchDataSuccess('success!'),
      })
      return (
        <PrintStateComponent componentName="SuccessComponent" result={result} />
      )
    }

    const page = await renderOnServer(() => <SuccessComponent />, {
      beforeRender: hydrate,
    })

    const expectedMarkup =
      'SuccessComponent - status:pending fetching:true data:undefined'

    expect(page.container.innerHTML).toBe(expectedMarkup)
    expect(fetchDataSuccess).toHaveBeenCalledTimes(0)

    await page.hydrate()

    page.expectCleanHydration()
    expect(consoleErrorMock).toHaveBeenCalledTimes(0)
    expect(fetchDataSuccess).toHaveBeenCalledTimes(1)
    expect(page.container.innerHTML).toBe(expectedMarkup)
    await vi.advanceTimersByTimeAsync(50)
    expect(fetchDataSuccess).toHaveBeenCalledTimes(1)
    expect(page.container.innerHTML).toBe(
      'SuccessComponent - status:success fetching:false data:success!',
    )
  })

  it('should not refetch fresh data after hydration', async () => {
    const key = createKey()
    const browserFetch = vi.fn<typeof fetchData<string>>(fetchData)
    const onRender = vi.fn<() => void>()

    function Post() {
      const { data } = useQuery({
        queryKey: key,
        queryFn: () => browserFetch('browser'),
        staleTime: 60_000,
      })
      onRender()
      return <p>{data}</p>
    }

    const page = await renderOnServer(
      (state) => (
        <HydrationBoundary state={state}>
          <Post />
        </HydrationBoundary>
      ),
      {
        prefetch: (client) =>
          query(client, { queryKey: key, queryFn: () => fetchData('server') }),
      },
    )
    onRender.mockClear()

    await page.hydrate()
    await vi.advanceTimersByTimeAsync(50)

    page.expectCleanHydration()
    expect(page.container.textContent).toBe('server')
    expect(browserFetch).toHaveBeenCalledTimes(0)
    expect(onRender).toHaveBeenCalledTimes(1)
  })

  it('should show an edit to the cache after hydration', async () => {
    const key = createKey()
    const browserFetch = vi.fn<typeof fetchData<string>>(fetchData)

    function Post() {
      const { data } = useQuery({
        queryKey: key,
        queryFn: () => browserFetch('browser'),
        staleTime: 60_000,
      })
      return <p>{data}</p>
    }

    const page = await renderOnServer(
      (state) => (
        <HydrationBoundary state={state}>
          <Post />
        </HydrationBoundary>
      ),
      {
        prefetch: (client) =>
          query(client, { queryKey: key, queryFn: () => fetchData('server') }),
      },
    )
    await page.hydrate()
    expect(page.container.textContent).toBe('server')

    setQueryData(page.client, key, 'edited')
    await vi.advanceTimersByTimeAsync(0)

    page.expectCleanHydration()
    expect(page.container.textContent).toBe('edited')
    expect(browserFetch).toHaveBeenCalledTimes(0)
  })

  describe('data that arrives after the HTML', () => {
    function createPage() {
      const key = createKey()
      const browserFetch = vi.fn<typeof fetchData<string>>(fetchData)
      const queryOptions = {
        queryKey: key,
        queryFn: () => browserFetch('browser'),
      }

      // Without Suspense, the server doesn't wait for the data
      function Title() {
        const { data, isPending } = useQuery(queryOptions)
        return <h1>{isPending ? 'pending' : data}</h1>
      }

      function Post() {
        const { data } = useSuspenseQuery(queryOptions)
        const [likes, setLikes] = React.useState(0)
        return (
          <button onClick={() => setLikes(likes + 1)}>
            {data}, likes: {likes}
          </button>
        )
      }

      return {
        key,
        browserFetch,
        Title,
        Post,
        prefetch: (client: QueryClient) => {
          void query(client, {
            queryKey: key,
            queryFn: () => fetchData('server'),
          })
        },
        like: () => fireEvent.click(screen.getByRole('button')),
      }
    }

    it('should show the data of useQuery without a refetch', async () => {
      const { key, browserFetch, Title, prefetch } = createPage()
      const page = await renderOnServer(
        (state) => (
          <HydrationBoundary state={state}>
            <Title />
          </HydrationBoundary>
        ),
        { prefetch },
      )
      expect(page.container.textContent).toBe('pending')

      await page.hydrate()
      expect(page.container.textContent).toBe('pending')

      await vi.advanceTimersByTimeAsync(10)
      await page.deliverData(key)
      page.expectCleanHydration()
      expect(page.container.textContent).toBe('server')
      expect(browserFetch).toHaveBeenCalledTimes(0)
    })

    it('should keep the HTML of useSuspenseQuery without a refetch', async () => {
      const { key, browserFetch, Post, prefetch, like } = createPage()
      const page = await renderOnServer(
        (state) => (
          <HydrationBoundary state={state}>
            <React.Suspense fallback="loading">
              <Post />
            </React.Suspense>
          </HydrationBoundary>
        ),
        { prefetch },
      )
      expect(page.container.textContent).toBe('server, likes: 0')

      // The post can't hydrate without its data
      await page.hydrate()
      like()
      expect(page.container.textContent).toBe('server, likes: 0')

      await page.deliverData(key)
      page.expectCleanHydration()
      like()
      expect(page.container.textContent).toBe('server, likes: 1')
      expect(browserFetch).toHaveBeenCalledTimes(0)
    })

    describe('in a late part', () => {
      async function renderLatePost() {
        const { Post, prefetch, ...rest } = createPage()
        const page = await renderOnServer(
          (state) => (
            <HydrationBoundary state={state}>
              <React.Suspense fallback="loading">
                <HydrateLate>
                  <Post />
                </HydrateLate>
              </React.Suspense>
            </HydrationBoundary>
          ),
          { prefetch },
        )
        await page.hydrate()
        return { page, ...rest }
      }

      it('should keep the HTML when the data arrives before the part can hydrate', async () => {
        const { page, key, browserFetch, like } = await renderLatePost()
        await page.deliverData(key)
        like()
        expect(page.container.textContent).toBe('server, likes: 0')

        await page.hydrateLateParts()
        page.expectCleanHydration()
        like()
        expect(page.container.textContent).toBe('server, likes: 1')
        expect(browserFetch).toHaveBeenCalledTimes(0)
      })

      it('should keep the HTML when the part can hydrate before the data arrives', async () => {
        const { page, key, browserFetch, like } = await renderLatePost()
        await page.hydrateLateParts()
        like()
        expect(page.container.textContent).toBe('server, likes: 0')

        await page.deliverData(key)
        page.expectCleanHydration()
        like()
        expect(page.container.textContent).toBe('server, likes: 1')
        expect(browserFetch).toHaveBeenCalledTimes(0)
      })
    })
  })
})
