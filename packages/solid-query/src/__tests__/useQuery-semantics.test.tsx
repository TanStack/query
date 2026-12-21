// The 2.0-native read-layer contract: data is an async computation — first
// loads suspend into <Loading>, settled reads are the value (non-nullable),
// refetches hold the committed UI until fresh data lands, and errors surface
// through the graph to <Errored>. These tests pin the semantics the rewrite
// is built around; the legacy suite pins v5 observer mechanics and is being
// re-pointed separately.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent } from '@solidjs/testing-library'
import { Errored, Loading, createSignal, isPending } from 'solid-js'
import { noop } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  QueryCache,
  QueryClient,
  experimental_streamedQuery,
  useQuery,
} from '..'
import { renderWithClient } from './utils'

describe('useQuery 2.0 read semantics', () => {
  let queryCache: QueryCache
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryCache = new QueryCache()
    queryClient = new QueryClient({ queryCache })
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('suspends the first load into <Loading> and renders data on settle', async () => {
    const key = createKey()

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'test'),
      }))
      return <span>{state.data}</span>
    }

    const rendered = renderWithClient(queryClient, () => (
      <Loading fallback={<span>loading</span>}>
        <Page />
      </Loading>
    ))

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('test')).toBeInTheDocument()
  })

  it('serves settled data without guards', async () => {
    const key = createKey()

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'test'),
      }))
      // The settled read is TData, not TData | undefined — method calls
      // need no optional chaining once the boundary has resolved.
      return <span>{state.data.toUpperCase()}</span>
    }

    const rendered = renderWithClient(queryClient, () => (
      <Loading fallback={<span>loading</span>}>
        <Page />
      </Loading>
    ))

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('TEST')).toBeInTheDocument()
  })

  it('holds the committed UI through a refetch and swaps when it lands', async () => {
    const key = createKey()
    let count = 0

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => `data${++count}`),
      }))
      return <span>{state.data}</span>
    }

    const rendered = renderWithClient(queryClient, () => (
      <Loading fallback={<span>loading</span>}>
        <Page />
      </Loading>
    ))

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data1')).toBeInTheDocument()

    void queryClient.invalidateQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(5)
    // Mid-refetch: previous committed value stays visible — no fallback.
    expect(rendered.getByText('data1')).toBeInTheDocument()
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(5)
    expect(rendered.getByText('data2')).toBeInTheDocument()
  })

  it('surfaces a first-load failure to <Errored>', async () => {
    const key = createKey()

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => Promise.reject(new Error('fetch failed'))),
        retry: false,
      }))
      return <span>{state.data}</span>
    }

    const rendered = renderWithClient(queryClient, () => (
      <Errored
        fallback={(err) => <span>error: {(err() as Error).message}</span>}
      >
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      </Errored>
    ))

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('error: fetch failed')).toBeInTheDocument()
  })

  it('keeps stale data and exposes error state when a refetch fails', async () => {
    const key = createKey()
    let count = 0

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() =>
            ++count === 1
              ? 'good'
              : Promise.reject(new Error('refetch failed')),
          ),
        retry: false,
      }))
      return (
        <div>
          <span>{state.data}</span>
          <span>refetchError: {String(state.isRefetchError)}</span>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => (
      <Errored fallback={() => <span>boundary</span>}>
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      </Errored>
    ))

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('good')).toBeInTheDocument()

    void queryClient.invalidateQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(10)
    // Stale data keeps serving; the failure is state, not a crash.
    expect(rendered.getByText('good')).toBeInTheDocument()
    expect(rendered.getByText('refetchError: true')).toBeInTheDocument()
    expect(rendered.queryByText('boundary')).not.toBeInTheDocument()
  })

  it('renders placeholderData immediately without suspending', async () => {
    const key = createKey()

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'real'),
        placeholderData: 'placeholder',
      }))
      return (
        <div>
          <span>{state.data}</span>
          <span>placeholder: {String(state.isPlaceholderData)}</span>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => (
      <Loading fallback={<span>loading</span>}>
        <Page />
      </Loading>
    ))

    expect(rendered.getByText('placeholder')).toBeInTheDocument()
    expect(rendered.getByText('placeholder: true')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('real')).toBeInTheDocument()
    expect(rendered.getByText('placeholder: false')).toBeInTheDocument()
  })

  it('renders initialData immediately while the mount refetch runs', async () => {
    const key = createKey()

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'fetched'),
        initialData: 'initial',
        staleTime: 0,
      }))
      return <span>{state.data}</span>
    }

    const rendered = renderWithClient(queryClient, () => (
      <Loading fallback={<span>loading</span>}>
        <Page />
      </Loading>
    ))

    expect(rendered.getByText('initial')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('fetched')).toBeInTheDocument()
  })

  it('applies select to the settled value', async () => {
    const key = createKey()

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => ({ name: 'solid' })),
        select: (d: { name: string }) => d.name.toUpperCase(),
      }))
      return <span>{state.data}</span>
    }

    const rendered = renderWithClient(queryClient, () => (
      <Loading fallback={<span>loading</span>}>
        <Page />
      </Loading>
    ))

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('SOLID')).toBeInTheDocument()
  })

  it('reflects setQueryData writes reactively', async () => {
    const key = createKey()

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'fetched'),
      }))
      return <span>{state.data}</span>
    }

    const rendered = renderWithClient(queryClient, () => (
      <Loading fallback={<span>loading</span>}>
        <Page />
      </Loading>
    ))

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('fetched')).toBeInTheDocument()

    queryClient.setQueryData(key, 'written')
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('written')).toBeInTheDocument()
  })

  it('suspends a disabled query until it is enabled', async () => {
    const key = createKey()
    const [enabled, setEnabled] = createSignal(false)

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'ready'),
        enabled: enabled(),
      }))
      return <span>{state.data}</span>
    }

    const rendered = renderWithClient(queryClient, () => (
      <Loading fallback={<span>loading</span>}>
        <Page />
      </Loading>
    ))

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(20)
    // Still parked: disabled means nothing is in flight to wait for.
    expect(rendered.getByText('loading')).toBeInTheDocument()

    setEnabled(true)
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('ready')).toBeInTheDocument()
  })

  it('exposes background fetch state reactively', async () => {
    const key = createKey()

    function Page() {
      const state = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'data'),
      }))
      return (
        <div>
          <span>{state.data}</span>
          <span>fetching: {String(state.isFetching)}</span>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => (
      <Loading fallback={<span>loading</span>}>
        <Page />
      </Loading>
    ))

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('fetching: false')).toBeInTheDocument()

    void queryClient.invalidateQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(5)
    expect(rendered.getByText('fetching: true')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(5)
    expect(rendered.getByText('fetching: false')).toBeInTheDocument()
  })

  it('settles isFetching after a key switch (settle events arrive before the hold commits)', async () => {
    // Regression: the cache-event subscription filtered by the committed
    // options hash only. On a key switch the new key's fetch settles while
    // the hold still serves the old options, so the settle event was dropped
    // — data landed (via the promise) but meta/isFetching stayed stale
    // forever. The filter now also matches the latest computed hash.
    const key = createKey()

    function Page() {
      const [id, setId] = createSignal(1)
      const state = useQuery(() => ({
        queryKey: [key, id()],
        queryFn: ({ queryKey: [, k] }) => sleep(10).then(() => `v${k}`),
      }))
      return (
        <div>
          <button onClick={() => setId(2)}>next</button>
          <div>data: {state.data}</div>
          <div>isFetching: {String(state.isFetching)}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => (
      <Loading fallback={<span>loading</span>}>
        <Page />
      </Loading>
    ))

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data: v1')).toBeInTheDocument()
    expect(rendered.getByText('isFetching: false')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /next/i }))
    await vi.advanceTimersByTimeAsync(5)
    // Committed UI held, background fetch observable.
    expect(rendered.getByText('data: v1')).toBeInTheDocument()
    expect(rendered.getByText('isFetching: true')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(5)
    expect(rendered.getByText('data: v2')).toBeInTheDocument()
    expect(rendered.getByText('isFetching: false')).toBeInTheDocument()
  })

  // `data` is a store projection: landings reconcile into the existing
  // proxy graph (keyed, default 'id') instead of replacing it — deep reads
  // are fine-grained and item identity survives across fetches.
  describe('data store face', () => {
    it('tracks deep reads at the leaf — unrelated changes do not re-run them', async () => {
      const key = createKey()
      let count = 0
      const nameRenders: Array<string> = []
      const doneRenders: Array<string> = []

      function Page() {
        const state = useQuery(() => ({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              count++
              return [
                { id: '1', name: 'first', done: false },
                // Only this item's `done` flips on refetch.
                { id: '2', name: 'second', done: count > 1 },
              ]
            }),
        }))
        return (
          <div>
            <span>
              {(() => {
                nameRenders.push(state.data[0]!.name)
                return state.data[0]!.name
              })()}
            </span>
            <span>
              done:{' '}
              {(() => {
                const v = String(state.data[1]!.done)
                doneRenders.push(v)
                return v
              })()}
            </span>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, () => (
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      ))

      await vi.advanceTimersByTimeAsync(10)
      expect(rendered.getByText('first')).toBeInTheDocument()
      expect(rendered.getByText('done: false')).toBeInTheDocument()

      void queryClient.refetchQueries({ queryKey: key })
      await vi.advanceTimersByTimeAsync(10)
      expect(rendered.getByText('done: true')).toBeInTheDocument()

      // The leaf that changed re-ran; the untouched leaf did not.
      expect(doneRenders).toStrictEqual(['false', 'true'])
      expect(nameRenders).toStrictEqual(['first'])
    })

    it('reconciles by a custom key', async () => {
      const key = createKey()
      let count = 0
      let state!: { data: Array<{ uuid: string; v: number }> }

      function Page() {
        state = useQuery(() => ({
          queryKey: key,
          reconcile: 'uuid',
          queryFn: () =>
            sleep(10).then(() => {
              count++
              return count === 1
                ? [
                    { uuid: 'a', v: 1 },
                    { uuid: 'b', v: 2 },
                  ]
                : // Reordered: keyed reconciliation must move the proxies,
                  // not rebuild them positionally.
                  [
                    { uuid: 'b', v: 2 },
                    { uuid: 'a', v: 3 },
                  ]
            }),
        }))
        return <span>v: {state.data[0]?.v}</span>
      }

      const rendered = renderWithClient(queryClient, () => (
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      ))

      await vi.advanceTimersByTimeAsync(10)
      expect(rendered.getByText('v: 1')).toBeInTheDocument()
      const a = state.data[0]
      const b = state.data[1]

      void queryClient.refetchQueries({ queryKey: key })
      await vi.advanceTimersByTimeAsync(10)
      expect(rendered.getByText('v: 2')).toBeInTheDocument()

      expect(state.data[0]).toBe(b)
      expect(state.data[1]).toBe(a)
      expect(state.data[1]!.v).toBe(3)
    })

    it('serves primitive data through the store face', async () => {
      const key = createKey()

      function Page() {
        const state = useQuery(() => ({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 42),
        }))
        return <span>n: {state.data}</span>
      }

      const rendered = renderWithClient(queryClient, () => (
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      ))

      await vi.advanceTimersByTimeAsync(10)
      expect(rendered.getByText('n: 42')).toBeInTheDocument()
    })
  })

  describe('cache removal', () => {
    // `removeQueries()` drops entries instead of refetching them, and a
    // mounted observer must not undo that: the read layer recomputes on the
    // 'removed' event, and rebuilding the entry there would re-point the
    // observer and let its mount-fetch policy repopulate the removed key.
    it('leaves a removed query out of the cache while an observer is mounted', async () => {
      const key = createKey()
      let fetches = 0
      const queryFn = () =>
        sleep(10).then(() => (++fetches === 1 ? 'v1' : 'v2'))
      const events: Array<string> = []

      function Page() {
        const state = useQuery(() => ({
          queryKey: key,
          queryFn,
          staleTime: 60_000,
        }))
        return <span>{state.data}</span>
      }

      const rendered = renderWithClient(queryClient, () => (
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      ))

      await vi.advanceTimersByTimeAsync(10)
      expect(rendered.getByText('v1')).toBeInTheDocument()

      queryCache.subscribe((event) => events.push(event.type))
      queryClient.removeQueries({ queryKey: key })
      await vi.advanceTimersByTimeAsync(30)

      // No 'added' behind the 'removed', so nothing re-created the entry.
      expect(events).toStrictEqual(['removed'])
      expect(queryCache.getAll()).toHaveLength(0)
      expect(queryClient.getQueryData(key)).toBeUndefined()
      // The removal is not a refetch trigger.
      expect(fetches).toBe(1)
      // The mounted reader holds the value it last had, rather than
      // suspending back into <Loading> over a key that no longer exists.
      expect(rendered.getByText('v1')).toBeInTheDocument()
    })

    it('picks up a real entry written after a removal', async () => {
      const key = createKey()

      function Page() {
        const state = useQuery(() => ({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'v1'),
          staleTime: 60_000,
        }))
        return <span>{state.data}</span>
      }

      const rendered = renderWithClient(queryClient, () => (
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      ))

      await vi.advanceTimersByTimeAsync(10)
      expect(rendered.getByText('v1')).toBeInTheDocument()

      queryClient.removeQueries({ queryKey: key })
      await vi.advanceTimersByTimeAsync(0)
      expect(queryCache.getAll()).toHaveLength(0)

      // The held-over entry must not shadow the cache once it owns the hash
      // again: a write rebuilds it, and the reader tracks the new instance.
      queryClient.setQueryData(key, 'v2')
      await vi.advanceTimersByTimeAsync(0)

      expect(queryCache.getAll()).toHaveLength(1)
      expect(rendered.getByText('v2')).toBeInTheDocument()
    })
  })

  // A fetch holds the committed value only for its own answer. Data written
  // to the cache while it runs — each chunk of a streamed query, a
  // setQueryData — shows when it lands, as in the other adapters (#12665).
  describe('writes during a fetch', () => {
    /** Streams `a<round>`, `b<round>`, `c<round>`, one every 10ms. */
    function streamedPage(
      key: Array<string>,
      refetchMode?: 'reset' | 'append' | 'replace',
    ) {
      let round = 0
      return function Page() {
        const state = useQuery(() => ({
          queryKey: key,
          queryFn: experimental_streamedQuery<string>({
            refetchMode,
            streamFn: async function* () {
              const current = ++round
              for (const chunk of ['a', 'b', 'c']) {
                await sleep(10)
                yield `${chunk}${current}`
              }
            },
          }),
        }))
        return (
          <span>
            {`${state.data.join(' ')} | ${state.status} | ${
              state.isFetching ? 'fetching' : 'idle'
            } | ${isPending(() => state.data) ? 'held' : 'live'}`}
          </span>
        )
      }
    }

    it('shows each chunk of a streamed first load as it lands', async () => {
      const key = createKey()
      const Page = streamedPage(key)

      const rendered = renderWithClient(queryClient, () => (
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      ))

      expect(rendered.getByText('loading')).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(10)
      expect(
        rendered.getByText('a1 | success | fetching | live'),
      ).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(10)
      expect(
        rendered.getByText('a1 b1 | success | fetching | live'),
      ).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(10)
      expect(
        rendered.getByText('a1 b1 c1 | success | idle | live'),
      ).toBeInTheDocument()
    })

    it('holds an append refetch until its first chunk, then shows each chunk', async () => {
      const key = createKey()
      const Page = streamedPage(key, 'append')

      const rendered = renderWithClient(queryClient, () => (
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      ))
      await vi.advanceTimersByTimeAsync(30)

      void queryClient.refetchQueries({ queryKey: key })
      await vi.advanceTimersByTimeAsync(5)
      expect(
        rendered.getByText('a1 b1 c1 | success | fetching | held'),
      ).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(5)
      expect(
        rendered.getByText('a1 b1 c1 a2 | success | fetching | live'),
      ).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(10)
      expect(
        rendered.getByText('a1 b1 c1 a2 b2 | success | fetching | live'),
      ).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(10)
      expect(
        rendered.getByText('a1 b1 c1 a2 b2 c2 | success | idle | live'),
      ).toBeInTheDocument()
    })

    it('holds the committed frame through a reset refetch until its first chunk', async () => {
      const key = createKey()
      const Page = streamedPage(key, 'reset')

      const rendered = renderWithClient(queryClient, () => (
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      ))
      await vi.advanceTimersByTimeAsync(30)

      void queryClient.refetchQueries({ queryKey: key })
      await vi.advanceTimersByTimeAsync(5)
      // The cache entry is reset to pending with no data; the page keeps
      // the frame, status included, without falling back to <Loading>.
      expect(queryClient.getQueryData(key)).toBeUndefined()
      expect(
        rendered.getByText('a1 b1 c1 | success | fetching | held'),
      ).toBeInTheDocument()
      expect(rendered.queryByText('loading')).not.toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(5)
      expect(
        rendered.getByText('a2 | success | fetching | live'),
      ).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(10)
      expect(
        rendered.getByText('a2 b2 | success | fetching | live'),
      ).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(10)
      expect(
        rendered.getByText('a2 b2 c2 | success | idle | live'),
      ).toBeInTheDocument()
    })

    it('holds a replace refetch until the stream ends, since its chunks stay out of the cache', async () => {
      const key = createKey()
      const Page = streamedPage(key, 'replace')

      const rendered = renderWithClient(queryClient, () => (
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      ))
      await vi.advanceTimersByTimeAsync(30)

      void queryClient.refetchQueries({ queryKey: key })
      await vi.advanceTimersByTimeAsync(20)
      expect(
        rendered.getByText('a1 b1 c1 | success | fetching | held'),
      ).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(10)
      expect(
        rendered.getByText('a2 b2 c2 | success | idle | live'),
      ).toBeInTheDocument()
    })

    it('shows a setQueryData during a refetch at once, and keeps holding for an equal value', async () => {
      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(() => ({
          queryKey: key,
          queryFn: () => sleep(10).then(() => `data${++count}`),
        }))
        return (
          <span>
            {`${state.data} | ${state.isFetching ? 'fetching' : 'idle'} | ${
              isPending(() => state.data) ? 'held' : 'live'
            }`}
          </span>
        )
      }

      const rendered = renderWithClient(queryClient, () => (
        <Loading fallback={<span>loading</span>}>
          <Page />
        </Loading>
      ))
      await vi.advanceTimersByTimeAsync(10)

      void queryClient.refetchQueries({ queryKey: key })
      await vi.advanceTimersByTimeAsync(2)
      expect(rendered.getByText('data1 | fetching | held')).toBeInTheDocument()

      // An equal value leaves the cache entry's data unchanged: still held.
      queryClient.setQueryData(key, 'data1')
      await vi.advanceTimersByTimeAsync(2)
      expect(rendered.getByText('data1 | fetching | held')).toBeInTheDocument()

      queryClient.setQueryData(key, 'written')
      await vi.advanceTimersByTimeAsync(2)
      expect(
        rendered.getByText('written | fetching | live'),
      ).toBeInTheDocument()

      // The refetch's own answer replaces the write when it lands.
      await vi.advanceTimersByTimeAsync(4)
      expect(rendered.getByText('data2 | idle | live')).toBeInTheDocument()
    })

    // Switching onto a key whose fetch another caller already started: this
    // hook never saw that fetch's start, and still holds for its answer.
    describe('joining a fetch already in flight', () => {
      function switchPage(keyA: Array<string>) {
        const [key, setKey] = createSignal(keyA)
        function Page() {
          const state = useQuery(() => ({
            queryKey: key(),
            queryFn: () => sleep(10).then(() => 'a'),
            throwOnError: true,
            // Keeps the switch's deferred options sync from refetching the
            // joined fetch's fresh answer.
            staleTime: 60_000,
          }))
          return (
            <span>
              {`${state.data} | ${
                isPending(() => state.data) ? 'held' : 'live'
              }`}
            </span>
          )
        }
        const rendered = renderWithClient(queryClient, () => (
          <Errored fallback={(err) => <span>error: {String(err())}</span>}>
            <Loading fallback={<span>loading</span>}>
              <Page />
            </Loading>
          </Errored>
        ))
        return { rendered, setKey }
      }

      function startFetchOfB(keyB: Array<string>) {
        queryClient
          .query({
            queryKey: keyB,
            queryFn: () => sleep(10).then(() => 'b-new'),
          })
          .catch(noop)
      }

      it('holds the committed value until the joined fetch lands', async () => {
        const keyA = createKey()
        const keyB = createKey()
        queryClient.setQueryData(keyB, 'b-old')
        const { rendered, setKey } = switchPage(keyA)
        await vi.advanceTimersByTimeAsync(10)
        expect(rendered.getByText('a | live')).toBeInTheDocument()

        startFetchOfB(keyB)
        await vi.advanceTimersByTimeAsync(2)
        setKey(keyB)
        await vi.advanceTimersByTimeAsync(2)
        expect(rendered.getByText('a | held')).toBeInTheDocument()

        await vi.advanceTimersByTimeAsync(6)
        expect(rendered.getByText('b-new | live')).toBeInTheDocument()
      })

      it('still shows a write made during the joined fetch', async () => {
        const keyA = createKey()
        const keyB = createKey()
        queryClient.setQueryData(keyB, 'b-old')
        const { rendered, setKey } = switchPage(keyA)
        await vi.advanceTimersByTimeAsync(10)

        startFetchOfB(keyB)
        await vi.advanceTimersByTimeAsync(2)
        setKey(keyB)
        await vi.advanceTimersByTimeAsync(2)
        expect(rendered.getByText('a | held')).toBeInTheDocument()

        queryClient.setQueryData(keyB, 'written')
        await vi.advanceTimersByTimeAsync(2)
        expect(rendered.getByText('written | live')).toBeInTheDocument()

        await vi.advanceTimersByTimeAsync(4)
        expect(rendered.getByText('b-new | live')).toBeInTheDocument()
      })

      it('does not throw a retained error while the joined fetch runs', async () => {
        const keyA = createKey()
        const keyB = createKey()
        queryClient.setQueryData(keyB, 'b-old')
        queryCache
          .find({ queryKey: keyB })!
          .setState({ status: 'error', error: new Error('stale error') })
        const { rendered, setKey } = switchPage(keyA)
        await vi.advanceTimersByTimeAsync(10)

        startFetchOfB(keyB)
        await vi.advanceTimersByTimeAsync(2)
        setKey(keyB)
        await vi.advanceTimersByTimeAsync(2)
        expect(rendered.queryByText(/error:/)).not.toBeInTheDocument()
        expect(rendered.getByText('a | held')).toBeInTheDocument()

        await vi.advanceTimersByTimeAsync(6)
        expect(rendered.getByText('b-new | live')).toBeInTheDocument()
      })
    })
  })
})
