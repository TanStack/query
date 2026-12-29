import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  QueryClient,
  QueryClientProvider,
  keepPreviousData,
  useQuery,
  useSuspenseInfiniteQuery,
  useSuspenseQueries,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { act, fireEvent, render } from '@testing-library/react'
import { startTransition, useDeferredValue } from 'react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithClient, renderWithSuspense } from './utils'

describe('react transitions', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('keeps the committed observer result when a render for another key suspends', async () => {
    const key = createKey()
    queryClient.setQueryData([key, 1], { value: 1 })
    queryClient.setQueryData([key, 2], { value: 2 })
    const pending = new Promise<void>(() => {})
    const renderB = vi.fn<(data: { selected: number } | undefined) => void>()
    const select = (data: { value: number }) => ({ selected: data.value })

    function Page() {
      const [id, setId] = React.useState(1)
      const { data } = useQuery({
        queryKey: [key, id],
        queryFn: () => Promise.resolve({ value: id }),
        staleTime: Infinity,
        select,
      })
      if (id === 2) {
        renderB(data)
        throw pending
      }
      return (
        <>
          <button onClick={() => startTransition(() => setId(2))}>
            switch
          </button>
          <div>data: {data?.selected}</div>
        </>
      )
    }

    const rendered = renderWithClient(
      queryClient,
      <React.Suspense fallback="loading">
        <Page />
      </React.Suspense>,
    )
    const queryA = queryClient.getQueryCache().find({ queryKey: [key, 1] })!
    const observer = queryA.observers[0]!
    const committed = observer.getCurrentResult()
    await act(() =>
      fireEvent.click(rendered.getByRole('button', { name: 'switch' })),
    )
    expect(renderB).toHaveBeenCalledWith({ selected: 2 })
    expect(observer.getCurrentResult()).toBe(committed)
    expect(observer.getCurrentQuery()).toBe(queryA)
    rendered.getByText('data: 1')

    await act(async () => {
      queryClient.setQueryData([key, 1], { value: 3 })
      await vi.advanceTimersByTimeAsync(0)
    })
    rendered.getByText('data: 3')
    expect(observer.getCurrentResult().data).toStrictEqual({ selected: 3 })
    expect(
      queryClient.getQueryCache().find({ queryKey: [key, 2] })!.observers,
    ).toStrictEqual([])
  })

  it('should keep values of old key around with useDeferredValue', async () => {
    const key = createKey()

    function Page() {
      const [count, setCount] = React.useState(0)
      const deferredCount = useDeferredValue(count)
      const query = useSuspenseQuery({
        queryKey: [key, deferredCount],
        queryFn: () => sleep(10).then(() => 'test' + deferredCount),
      })

      return (
        <div>
          <button onClick={() => setCount((c) => c + 1)}>increment</button>
          <div>data: {query.data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: test0')).toBeInTheDocument()

    await act(() =>
      fireEvent.click(rendered.getByRole('button', { name: 'increment' })),
    )
    expect(rendered.getByText('data: test0')).toBeVisible()
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: test1')).toBeInTheDocument()
  })

  it('should keep values of old key around with startTransition', async () => {
    const key = createKey()

    function Page() {
      const [count, setCount] = React.useState(0)
      const query = useSuspenseQuery({
        queryKey: [key, count],
        queryFn: () => sleep(10).then(() => 'test' + count),
      })

      return (
        <div>
          <button onClick={() => startTransition(() => setCount((c) => c + 1))}>
            increment
          </button>
          <div>data: {query.data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: test0')).toBeInTheDocument()

    await act(() =>
      fireEvent.click(rendered.getByRole('button', { name: 'increment' })),
    )
    expect(rendered.getByText('data: test0')).toBeVisible()
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: test1')).toBeInTheDocument()
  })

  it.each([
    ['startTransition', 'static'],
    ['startTransition', 'keepPreviousData'],
    ['useDeferredValue', 'static'],
    ['useDeferredValue', 'keepPreviousData'],
  ] as const)(
    'should use %s with %s placeholderData',
    async (transition, placeholderMode) => {
      const key = createKey()
      const queryFn = vi.fn<(count: number) => Promise<string>>(
        (count: number) => sleep(10).then(() => `test${count}`),
      )

      function Page() {
        const [count, setCount] = React.useState(0)
        const deferredCount = useDeferredValue(count)
        const queryCount =
          transition === 'useDeferredValue' ? deferredCount : count
        const query = useSuspenseQuery({
          queryKey: [key, queryCount],
          queryFn: () => queryFn(queryCount),
          placeholderData:
            placeholderMode === 'static' ? 'placeholder' : keepPreviousData,
        })

        return (
          <div>
            <button
              onClick={() => {
                if (transition === 'startTransition') {
                  startTransition(() => setCount((value) => value + 1))
                } else {
                  setCount((value) => value + 1)
                }
              }}
            >
              increment
            </button>
            <div>data: {query.data}</div>
            <div>placeholder: {String(query.isPlaceholderData)}</div>
          </div>
        )
      }

      const rendered = await renderWithSuspense(queryClient, <Page />)

      expect(
        rendered.getByText(
          placeholderMode === 'static' ? 'data: placeholder' : 'loading',
        ),
      ).toBeInTheDocument()

      await act(() => vi.advanceTimersByTimeAsync(11))
      expect(rendered.getByText('data: test0')).toBeInTheDocument()
      expect(rendered.getByText('placeholder: false')).toBeInTheDocument()

      await act(() =>
        fireEvent.click(rendered.getByRole('button', { name: 'increment' })),
      )

      expect(rendered.queryByText('loading')).not.toBeInTheDocument()
      expect(
        rendered.getByText(
          placeholderMode === 'static' ? 'data: placeholder' : 'data: test0',
        ),
      ).toBeInTheDocument()
      expect(rendered.getByText('placeholder: true')).toBeInTheDocument()
      expect(queryFn).toHaveBeenCalledTimes(2)

      await act(() => vi.advanceTimersByTimeAsync(11))
      expect(rendered.getByText('data: test1')).toBeInTheDocument()
      expect(rendered.getByText('placeholder: false')).toBeInTheDocument()
      expect(queryFn).toHaveBeenCalledTimes(2)
    },
  )

  it.each([
    ['startTransition', 'static'],
    ['startTransition', 'keepPreviousData'],
    ['useDeferredValue', 'static'],
    ['useDeferredValue', 'keepPreviousData'],
  ] as const)(
    'should start a %s placeholder query with %s before a sibling suspends',
    async (transition, placeholderMode) => {
      const key = createKey()
      const placeholderQueryFn = vi.fn<(count: number) => Promise<string>>(
        (count: number) => sleep(10).then(() => `placeholder-query-${count}`),
      )
      const suspenseQueryFn = vi.fn<(count: number) => Promise<string>>(
        (count: number) => sleep(10).then(() => `suspense-query-${count}`),
      )

      function PlaceholderQuery({ count }: { count: number }) {
        const query = useSuspenseQuery({
          queryKey: [...key, 'placeholder', count],
          queryFn: () => placeholderQueryFn(count),
          placeholderData:
            placeholderMode === 'static' ? 'placeholder' : keepPreviousData,
        })
        return <div>{query.data}</div>
      }

      function SuspenseQuery({ count }: { count: number }) {
        const query = useSuspenseQuery({
          queryKey: [...key, 'suspense', count],
          queryFn: () => suspenseQueryFn(count),
        })
        return <div>{query.data}</div>
      }

      function Page() {
        const [count, setCount] = React.useState(0)
        const deferredCount = useDeferredValue(count)
        const queryCount =
          transition === 'useDeferredValue' ? deferredCount : count

        return (
          <>
            <button
              onClick={() => {
                if (transition === 'startTransition') {
                  startTransition(() => setCount((value) => value + 1))
                } else {
                  setCount((value) => value + 1)
                }
              }}
            >
              increment
            </button>
            <React.Suspense fallback="placeholder loading">
              <PlaceholderQuery count={queryCount} />
            </React.Suspense>
            <React.Suspense fallback="suspense loading">
              <SuspenseQuery count={queryCount} />
            </React.Suspense>
          </>
        )
      }

      const rendered = await renderWithSuspense(queryClient, <Page />)

      await act(() => vi.advanceTimersByTimeAsync(11))
      expect(rendered.getByText('placeholder-query-0')).toBeInTheDocument()
      expect(rendered.getByText('suspense-query-0')).toBeInTheDocument()

      await act(() =>
        fireEvent.click(rendered.getByRole('button', { name: 'increment' })),
      )

      expect(rendered.getByText('placeholder-query-0')).toBeInTheDocument()
      expect(rendered.getByText('suspense-query-0')).toBeInTheDocument()
      expect(placeholderQueryFn).toHaveBeenCalledTimes(2)
      expect(suspenseQueryFn).toHaveBeenCalledTimes(2)

      await act(() => vi.advanceTimersByTimeAsync(11))
      expect(rendered.getByText('placeholder-query-1')).toBeInTheDocument()
      expect(rendered.getByText('suspense-query-1')).toBeInTheDocument()
      expect(placeholderQueryFn).toHaveBeenCalledTimes(2)
    },
  )

  it('should fetch a placeholder query for an abandoned transition', async () => {
    const key = createKey()
    const placeholderQueryFn = vi.fn<(count: number) => Promise<string>>(
      (count: number) => sleep(10).then(() => `placeholder-query-${count}`),
    )
    const suspenseQueryFn = vi.fn<(count: number) => Promise<string>>(
      (count: number) => sleep(10).then(() => `suspense-query-${count}`),
    )

    queryClient.setQueryData([...key, 'placeholder', 0], 'placeholder-query-0')
    queryClient.setQueryData([...key, 'suspense', 0], 'suspense-query-0')

    function Page({ hide }: { hide: () => void }) {
      const [count, setCount] = React.useState(0)
      const placeholderQuery = useSuspenseQuery({
        queryKey: [...key, 'placeholder', count],
        queryFn: () => placeholderQueryFn(count),
        placeholderData: keepPreviousData,
      })
      const suspenseQuery = useSuspenseQuery({
        queryKey: [...key, 'suspense', count],
        queryFn: () => suspenseQueryFn(count),
      })

      return (
        <>
          <button
            onClick={() =>
              startTransition(() => setCount((value) => value + 1))
            }
          >
            increment
          </button>
          <button onClick={hide}>hide</button>
          <div>{placeholderQuery.data}</div>
          <div>{suspenseQuery.data}</div>
        </>
      )
    }

    function App() {
      const [show, setShow] = React.useState(true)
      return show ? <Page hide={() => setShow(false)} /> : <div>hidden</div>
    }

    const rendered = await renderWithSuspense(queryClient, <App />)

    expect(rendered.getByText('placeholder-query-0')).toBeInTheDocument()
    expect(rendered.getByText('suspense-query-0')).toBeInTheDocument()

    await act(() =>
      fireEvent.click(rendered.getByRole('button', { name: 'increment' })),
    )
    expect(placeholderQueryFn).toHaveBeenCalledWith(1)
    expect(suspenseQueryFn).toHaveBeenCalledWith(1)

    await act(() =>
      fireEvent.click(rendered.getByRole('button', { name: 'hide' })),
    )
    expect(rendered.getByText('hidden')).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(placeholderQueryFn).toHaveBeenCalledWith(1)
  })

  describe('when the fetch settles while React waits to continue the render', () => {
    async function mountInTransition(useData: () => string) {
      const onRecoverableError = vi.fn<(error: unknown) => void>()
      const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined)

      function Page() {
        const data = useData()
        // A hook after the query fails if the query calls different hooks when React continues.
        const [suffix] = React.useState('!')
        return <div>{data + suffix}</div>
      }

      function App() {
        const [show, setShow] = React.useState(false)
        return show ? (
          <Page />
        ) : (
          <button onClick={() => startTransition(() => setShow(true))}>
            show
          </button>
        )
      }

      const rendered = render(
        <QueryClientProvider client={queryClient}>
          <React.Suspense fallback="loading">
            <App />
          </React.Suspense>
        </QueryClientProvider>,
        { onRecoverableError },
      )
      // Must be awaited. A synchronous act() never continues the render, which hides the errors.
      await act(async () => {
        fireEvent.click(rendered.getByRole('button', { name: 'show' }))
        await vi.advanceTimersByTimeAsync(0)
      })

      return { rendered, onRecoverableError, consoleError }
    }

    it('should keep the hook order with useSuspenseQuery', async () => {
      const key = createKey()
      const { rendered, onRecoverableError, consoleError } =
        await mountInTransition(
          () => useSuspenseQuery({ queryKey: key, queryFn: () => 'data' }).data,
        )

      expect(rendered.getByText('data!')).toBeInTheDocument()
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(consoleError).not.toHaveBeenCalled()
    })

    it('should keep the hook order with useSuspenseInfiniteQuery', async () => {
      const key = createKey()
      const { rendered, onRecoverableError, consoleError } =
        await mountInTransition(() =>
          useSuspenseInfiniteQuery({
            queryKey: key,
            queryFn: () => 'data',
            initialPageParam: 0,
            getNextPageParam: () => undefined,
          }).data.pages.join(),
        )

      expect(rendered.getByText('data!')).toBeInTheDocument()
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(consoleError).not.toHaveBeenCalled()
    })

    it('should keep the hook order with useSuspenseQueries', async () => {
      const key = createKey()
      const { rendered, onRecoverableError, consoleError } =
        await mountInTransition(() =>
          useSuspenseQueries({
            queries: [
              { queryKey: [key, 1], queryFn: () => 'data1' },
              { queryKey: [key, 2], queryFn: () => 'data2' },
            ],
          })
            .map((result) => result.data)
            .join(),
        )

      expect(rendered.getByText('data1,data2!')).toBeInTheDocument()
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(consoleError).not.toHaveBeenCalled()
    })

    it('should not render without data when a later query is still pending', async () => {
      const key = createKey()
      const seen: Array<Array<string>> = []
      const { rendered, onRecoverableError, consoleError } =
        await mountInTransition(() => {
          const data = useSuspenseQueries({
            queries: [
              { queryKey: [key, 'fast'], queryFn: () => 'fast' },
              {
                queryKey: [key, 'slow'],
                queryFn: () => sleep(10).then(() => 'slow'),
              },
            ],
          }).map((result) => result.data)
          seen.push(data)
          return data.join()
        })
      await act(() => vi.advanceTimersByTimeAsync(10))

      expect(rendered.getByText('fast,slow!')).toBeInTheDocument()
      expect(seen.flat()).not.toContain(undefined)
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(consoleError).not.toHaveBeenCalled()
    })

    it('should not warn about an uncached promise when another query shows placeholder data', async () => {
      const key = createKey()
      const { rendered, onRecoverableError, consoleError } =
        await mountInTransition(() => {
          const first = useSuspenseQuery({
            queryKey: [key, 1],
            queryFn: () => 'data1',
            placeholderData: 'placeholder',
          })
          const second = useSuspenseQuery({
            queryKey: [key, 2],
            queryFn: () => 'data2',
          })
          return `${first.data},${second.data}`
        })

      expect(rendered.getByText('data1,data2!')).toBeInTheDocument()
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(consoleError).not.toHaveBeenCalled()
    })

    it('should keep the hook order when the key changes to a query that has data', async () => {
      const key = createKey()
      let id = 1
      queryClient.setQueryData([key, 2], 'post 2')

      const { rendered, onRecoverableError } = await mountInTransition(() => {
        const currentId = React.useSyncExternalStore(
          () => () => undefined,
          () => id,
        )
        return useSuspenseQuery({
          queryKey: [key, currentId],
          queryFn: () => {
            id = 2
            return 'post 1'
          },
          staleTime: Infinity,
        }).data
      })

      expect(rendered.getByText('post 2!')).toBeInTheDocument()
      expect(onRecoverableError).not.toHaveBeenCalled()
    })

    it('should not warn about an uncached promise when two lists start with the same query', async () => {
      const key = createKey()
      const { rendered, onRecoverableError, consoleError } =
        await mountInTransition(() => {
          const getQuery = (id: string) => ({
            queryKey: [key, id],
            queryFn: () => id,
          })
          const first = useSuspenseQueries({
            queries: [getQuery('a'), getQuery('b')],
          })
          const second = useSuspenseQueries({
            queries: [getQuery('a'), getQuery('c')],
          })
          return [...first, ...second].map((result) => result.data).join()
        })

      expect(rendered.getByText('a,b,a,c!')).toBeInTheDocument()
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(consoleError).not.toHaveBeenCalled()
    })

    // React can log the "uncached promise" warning here. The queries really have changed, so there is
    // no earlier promise to give it.
    it.each([
      { change: 'gets shorter', before: [1, 2], after: [1] },
      { change: 'gets longer', before: [1], after: [1, 2] },
      { change: 'gets another key', before: [1], after: [2] },
    ])(
      'should not render without data when a list from an external store $change',
      async ({ before, after }) => {
        const key = createKey()
        const seen: Array<string> = []
        const title = Promise.resolve('Posts')
        let ids = before
        for (const id of before) {
          queryClient.setQueryData([key, id], `post ${id}`)
        }

        const { rendered, onRecoverableError } = await mountInTransition(() => {
          const currentIds = React.useSyncExternalStore(
            () => () => undefined,
            () => ids,
          )
          const posts = useSuspenseQueries({
            queries: currentIds.map((id) => ({
              queryKey: [key, id],
              queryFn: () => sleep(10).then(() => `post ${id}`),
              staleTime: Infinity,
            })),
          })
          const data = posts.map((post) => String(post.data)).join()
          seen.push(data)
          // The list changes while React waits for the title.
          ids = after
          return `${React.use(title)}: ${data}`
        })
        await act(() => vi.advanceTimersByTimeAsync(10))

        const expected = after.map((id) => `post ${id}`).join()
        expect(rendered.getByText(`Posts: ${expected}!`)).toBeInTheDocument()
        expect(seen.join()).not.toContain('undefined')
        expect(onRecoverableError).not.toHaveBeenCalled()
      },
    )
  })

  it('should render rows that share a boundary when a dependent query resolves immediately', async () => {
    const key = createKey()

    function Row({ id }: { id: number }) {
      const first = useSuspenseQuery({
        queryKey: [key, 'first', id],
        queryFn: () => sleep(10).then(() => `first${id}`),
      })
      const second = useSuspenseQuery({
        queryKey: [key, 'second', first.data],
        queryFn: () => `second${id}`,
      })
      const [suffix] = React.useState('!')
      return <div>{second.data + suffix}</div>
    }

    // No transition. React also waits for data when it retries a suspended boundary.
    // With fewer than three rows, the same bug can recover or not show up at all.
    const rendered = await renderWithSuspense(
      queryClient,
      <>
        <Row id={1} />
        <Row id={2} />
        <Row id={3} />
      </>,
    )
    expect(rendered.getByText('loading')).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('second1!')).toBeInTheDocument()
    expect(rendered.getByText('second2!')).toBeInTheDocument()
    expect(rendered.getByText('second3!')).toBeInTheDocument()
  })

  it('should not suspend on a query that settled while another query was pending', async () => {
    const key = createKey()
    const slow = {
      queryKey: [key, 'slow'],
      queryFn: () => sleep(20).then(() => 'slow'),
    }
    const fast = {
      queryKey: [key, 'fast'],
      queryFn: () => sleep(10).then(() => 'fast'),
    }
    const onFallback = vi.fn<() => void>()

    function Both() {
      const results = useSuspenseQueries({ queries: [slow, fast] })
      return <div>{results.map((result) => result.data).join()}</div>
    }

    function Fast() {
      return <div>only {useSuspenseQuery(fast).data}</div>
    }

    function Fallback() {
      React.useLayoutEffect(onFallback, [])
      return <div>loading fast</div>
    }

    function App() {
      const [show, setShow] = React.useState(false)
      return (
        <>
          <button onClick={() => setShow(true)}>show</button>
          <React.Suspense fallback="loading both">
            <Both />
          </React.Suspense>
          <React.Suspense fallback={<Fallback />}>
            {show ? <Fast /> : null}
          </React.Suspense>
        </>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <App />)
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('loading both')).toBeInTheDocument()

    await act(() =>
      fireEvent.click(rendered.getByRole('button', { name: 'show' })),
    )
    expect(rendered.getByText('only fast')).toBeInTheDocument()
    expect(onFallback).not.toHaveBeenCalled()
  })

  it('should wait for the data of every suspense query when the first one settles during the render', async () => {
    const key = createKey()
    const states: Array<string> = []

    function Results() {
      const [fast, slow] = useSuspenseQueries({
        queries: [
          {
            queryKey: [key, 'fast'],
            queryFn: () => Promise.resolve('fast'),
          },
          {
            queryKey: [key, 'slow'],
            queryFn: () => sleep(10).then(() => 'slow'),
          },
        ],
      })
      states.push(`${fast.data}, ${slow.data}`)

      return <div>{states.at(-1)}</div>
    }

    function Page() {
      const [isOpen, setIsOpen] = React.useState(false)

      return (
        <>
          <button onClick={() => startTransition(() => setIsOpen(true))}>
            open
          </button>
          {isOpen ? <Results /> : null}
        </>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)
    await act(() =>
      fireEvent.click(rendered.getByRole('button', { name: 'open' })),
    )
    await act(() => vi.advanceTimersByTimeAsync(11))

    expect(rendered.getByText('fast, slow')).toBeInTheDocument()
    expect(new Set(states)).toStrictEqual(new Set(['fast, slow']))
  })
})
