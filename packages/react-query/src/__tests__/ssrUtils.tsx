import { text } from 'node:stream/consumers'
import {
  QueryClient,
  QueryClientProvider,
  clear,
  defaultShouldDehydrateQuery,
  dehydrate,
  hashKey,
} from '@tanstack/react-query'
import { act } from '@testing-library/react'
import * as React from 'react'
import { hydrateRoot } from 'react-dom/client'
import { prerenderToNodeStream } from 'react-dom/static.node'
import { expect, onTestFinished, vi } from 'vitest'
import { setIsServer } from './utils'
import type { DehydratedState, QueryKey } from '@tanstack/react-query'
import type { Root } from 'react-dom/client'

// Taken before a test can fake or spy on them. React's server renderer needs turns of the real event loop, so
// waiting for it with a fake `setImmediate` would never end.
const realSetImmediate = setImmediate
const realConsoleError = console.error

// React's server renderer continues in a later turn of the event loop when a promise has settled. In the browser,
// waiting inside `act` keeps promises that settle late from doing so outside it, which React warns about. A few
// turns leave room for work that schedules more work.
async function letReactWork() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise((resolve) => realSetImmediate(resolve))
  }
}

// Moves the fake clock until the server is done, so that a `queryFn` can use `sleep`
async function waitForServer<TValue>(work: Promise<TValue>): Promise<TValue> {
  let isDone = false
  const onDone = () => {
    isDone = true
  }
  work.then(onDone, onDone)

  await letReactWork()
  for (let waited = 0; !isDone; waited += 10) {
    if (waited >= 10_000) {
      throw new Error('The server is not done after 10 seconds')
    }
    await vi.advanceTimersByTimeAsync(10)
    await letReactWork()
  }
  return work
}

const LatePartContext = React.createContext<Promise<void> | undefined>(
  undefined,
)

/**
 * Holds back its children in the browser until `hydrateLateParts()`, like code that is still loading. Has no
 * effect on the server. Needs a Suspense boundary above it.
 */
export function HydrateLate({ children }: { children: React.ReactNode }) {
  const canHydrate = React.use(LatePartContext)
  if (canHydrate) {
    React.use(canHydrate)
  }
  return children
}

/**
 * Renders on the server until everything is done, and puts the complete HTML on the page. The test then decides
 * when the browser starts, when the data of pending queries arrives and when late parts hydrate. HTML that is
 * streamed to a running page needs a real browser.
 *
 * Needs fake timers, and moves the clock while the server works. Use it once per test.
 *
 * An unexpected hydration error fails the test when it ends, this captures both mismatches and other errors that
 * React recovers from.
 *
 * @param ui - Called once on the server and once in the browser, with the dehydrated state for each.
 * @param options.prefetch - Fills the client that is dehydrated. Return a promise to wait for it. A query that is
 * still pending after that is dehydrated as pending.
 * @param options.beforeRender - Called with the client and the dehydrated state before React starts, on the server
 * and in the browser. Works like frameworks that call `hydrate()` themselves instead of using `HydrationBoundary`,
 * like TanStack Start. On the server, Start instead renders with the client it fetched with and doesn't hydrate.
 * @example
 * ```tsx
 * const page = await renderOnServer(
 *   (state) => <HydrationBoundary state={state}>...</HydrationBoundary>,
 *   { prefetch: (client) => void query(client, { queryKey, queryFn }) },
 * )
 * await page.hydrate()
 * await vi.advanceTimersByTimeAsync(10) // The server's fetch is done
 * await page.deliverData(queryKey)
 * page.expectCleanHydration()
 * ```
 */
export async function renderOnServer(
  ui: (state: DehydratedState) => React.ReactNode,
  {
    prefetch,
    beforeRender,
  }: {
    prefetch?: (client: QueryClient) => unknown
    beforeRender?: (client: QueryClient, state: DehydratedState) => void
  } = {},
) {
  // -- Server --
  async function renderHtml() {
    const prefetchClient = new QueryClient()
    await prefetch?.(prefetchClient)
    const state = dehydrate(prefetchClient, {
      // By default, pending queries are left out
      shouldDehydrateQuery: (query) =>
        defaultShouldDehydrateQuery(query) || query.state.status === 'pending',
    })

    const client = new QueryClient()
    beforeRender?.(client, state)
    const { prelude } = await prerenderToNodeStream(
      <QueryClientProvider client={client}>{ui(state)}</QueryClientProvider>,
      // React otherwise puts large Suspense boundaries last, with a script that moves them to their place. Scripts
      // in `innerHTML` don't run, so the page would only have the fallback.
      { progressiveChunkSize: Infinity },
    )
    return { state, html: await text(prelude) }
  }

  const restoreIsServer = setIsServer(true)
  const server = await waitForServer(renderHtml()).finally(restoreIsServer)

  // -- Browser --
  const { browserState, deliverPromise } = sendToBrowser(server.state)
  const browserClient = new QueryClient()
  const lateParts = Promise.withResolvers<void>()
  const hydrationErrors: Array<unknown> = []
  let root: Root | undefined

  const container = document.createElement('div')
  container.innerHTML = server.html
  document.body.append(container)
  const serverNodes = getNodes(container)

  const originalConsoleError = console.error
  const consoleErrorWrapper: typeof console.error = (...args) => {
    const message = String(args[0])
    // React warns when two renderers use the same context at the same time. Here the server and the browser share
    // contexts, but they take turns. Real ones share nothing, so users never see this.
    if (message.startsWith('Detected multiple renderers')) {
      return
    }
    // The only mismatch that React just logs. It keeps the server's attribute.
    if (message.startsWith('A tree hydrated but some attributes')) {
      hydrationErrors.push(message)
    }
    originalConsoleError(...args)
  }
  console.error = consoleErrorWrapper

  async function update(callback: () => unknown) {
    if (console.error !== consoleErrorWrapper) {
      throw new Error(
        'Spy on console.error before renderOnServer(), and restore it after the last step. Mismatches could be missed otherwise',
      )
    }
    await act(async () => {
      await callback()
      await letReactWork()
    })
  }

  onTestFinished(() => {
    act(() => root?.unmount())
    clear(browserClient)
    container.remove()

    // Vitest restores a spy from after the render to the wrapper, so let it do that first
    vi.restoreAllMocks()
    console.error = realConsoleError

    expect(
      hydrationErrors,
      'Unexpected hydration errors. A test that expects them has to call takeHydrationErrors()',
    ).toStrictEqual([])
  })

  return {
    container,

    /** The browser's client. Can be used before `hydrate()` too. */
    client: browserClient,

    hydrate: () =>
      update(() => {
        beforeRender?.(browserClient, browserState)
        root = hydrateRoot(
          container,
          <LatePartContext value={lateParts.promise}>
            <QueryClientProvider client={browserClient}>
              {ui(browserState)}
            </QueryClientProvider>
          </LatePartContext>,
          { onRecoverableError: (error) => hydrationErrors.push(error) },
        )
      }),

    /**
     * Delivers the data of a query that was dehydrated as pending. If the server is still fetching it, the test has
     * to move the clock first.
     */
    deliverData: (queryKey: QueryKey) => update(() => deliverPromise(queryKey)),

    /** Lets the children of `HydrateLate` hydrate. */
    hydrateLateParts: () => update(() => lateParts.resolve()),

    /** Returns the hydration errors so far, and keeps them from failing the test. */
    takeHydrationErrors: () => hydrationErrors.splice(0),

    /**
     * Checks that there are no hydration errors, and that all DOM nodes from the server are still there. Call it
     * before the test does something that removes nodes on purpose.
     *
     * It doesn't prove that everything has hydrated, so also interact with the page.
     */
    expectCleanHydration: () => {
      if (!root) {
        throw new Error('Call hydrate() first')
      }
      expect(hydrationErrors, 'Hydration errors').toStrictEqual([])
      expect(
        serverNodes.filter((node) => !container.contains(node)),
        'Replaced server nodes',
      ).toStrictEqual([])
    },
  }
}

/**
 * Copies the dehydrated state for the browser. This is the only place that knows how a pending query is
 * dehydrated.
 *
 * Mutations and settled queries go through JSON, so the browser can't share objects with the server. A pending
 * query has a promise, which is replaced by one that the test settles. With the server's own promise, the data
 * would arrive in the browser as soon as the server has it.
 *
 * Unlike the promises from React Server Components, these can't be read synchronously once they have resolved.
 */
function sendToBrowser(serverState: DehydratedState) {
  const pending = new Map<string, () => void>()

  const browserState: DehydratedState = {
    mutations: copyAsJson(serverState.mutations),
    queries: serverState.queries.map(({ promise, ...query }) => {
      if (!promise) {
        return copyAsJson(query)
      }
      const browserPromise = Promise.withResolvers<unknown>()
      let result: { data: unknown } | undefined
      let hasFailed = false
      promise.then(
        (data) => {
          result = { data }
        },
        () => {
          hasFailed = true
        },
      )
      pending.set(query.queryHash, () => {
        if (hasFailed) {
          throw new Error(
            `${query.queryHash} failed on the server. Delivering failures isn't supported yet`,
          )
        }
        if (!result) {
          throw new Error(
            `The server has no data for ${query.queryHash} yet. Move the clock first`,
          )
        }
        browserPromise.resolve(copyAsJson(result.data))
      })
      return { ...copyAsJson(query), promise: browserPromise.promise }
    }),
  }

  return {
    browserState,
    deliverPromise: (queryKey: QueryKey) => {
      const deliver = pending.get(hashKey(queryKey))
      if (!deliver) {
        throw new Error(`${hashKey(queryKey)} was not dehydrated as pending`)
      }
      deliver()
    },
  }
}

function copyAsJson<TValue>(value: TValue): TValue {
  return JSON.parse(JSON.stringify(value))
}

function getNodes(parent: Element) {
  const walker = document.createTreeWalker(
    parent,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  )
  const nodes: Array<Node> = []
  while (walker.nextNode()) {
    nodes.push(walker.currentNode)
  }
  return nodes
}
