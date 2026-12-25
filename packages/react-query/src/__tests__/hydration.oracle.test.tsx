/* oxlint-disable vitest/require-hook -- 'oracleProperty' registers a test, like 'it' */
/* oxlint-disable typescript/require-await -- 'act' flushes pending work only when its callback is async */
// cspell:ignore Ciarán Curley Ephem
/**
 * This oracle owns what `useQuery`, `useQueries` and `useSuspenseQuery` render
 * for a query that a `HydrationBoundary` carries, on the server and while
 * React hydrates that HTML. It owns `src/useBaseQuery.ts#useBaseQuery`,
 * `src/useQueries.ts#useQueries` and
 * `src/HydrationBoundary.tsx#HydrationBoundary`.
 *
 * ```tsx
 * // on the server the query is pending at dehydrate(), and its promise is streamed
 * <HydrationBoundary state={dehydrate(queryClient)}><Users /></HydrationBoundary>
 * // → the server HTML says "pending", also when the promise settled before <Users /> rendered
 * // → the first hydration render says "pending", whatever the client cache holds by then
 * // → after hydration commits it says "success", with no fetch of its own
 * // → a client-side render under a new `state` says "success" at once, when the promise has settled
 * ```
 *
 * Why does a component that already has its data render "pending"? Because the
 * HTML it must attach to says "pending". React hydrates a Suspense boundary
 * whenever it gets to it, which can be long after the `HydrationBoundary`
 * above it hydrated, and the cache does not wait: the streamed promise
 * settles, another component writes the data, a fetch starts. Neither does the
 * clock: cached HTML can hydrate days later, when its data is stale. A hook that
 * reads the cache during hydration renders something the server never sent,
 * and React throws the server HTML away.
 *
 * Three parts decide every observation. The dehydrated state is the query as
 * `dehydrate()` saw it, and it is the only thing both the server and the
 * client have. The client cache starts as that state and then moves with every
 * event. Mounting is when the hook subscribes, and it starts a fetch when the
 * hook is enabled, nothing is in flight, and the data is missing, stale or
 * invalidated.
 *
 * Agrees with the server: for every query in a boundary's `state`, every hook
 * and option set, every ordering of events and however much time passes, the
 * first hydration render equals the server HTML and React reports no hydration
 * error, so data that was fresh on the server renders as fresh. React states
 * it: "The server snapshot must be the same between the client and the
 * server". Decided by the dehydrated state: both show the result for the
 * dehydrated state, so the server renders a streamed pending query as pending
 * even when its promise has settled; a component that wants the data in its
 * HTML uses a Suspense hook. Catches up: once hydration commits, the hook
 * shows the client cache, and its `queryFn` runs only when mounting starts a
 * fetch. Outside hydration: a client-side render never shows the dehydrated
 * state in place of the cache. Renders once: when nothing the component reads
 * differs between the dehydrated state and the client cache, hydrating renders
 * it once and keeps the server HTML of a Suspense boundary below it whose code
 * has not loaded, because React discards that HTML when the component renders
 * again. No errors: none of this logs an error, which
 * is where React reports a server snapshot that is not cached.
 *
 * The model keeps a four-field cache record (data, fetching, invalidated, old),
 * steps it through the plan's events, and renders it with the hook's options.
 * It never looks at the trace. The driver renders the real hooks with
 * `renderToString` and `hydrateRoot`, delivers the promise as a thenable that
 * calls back synchronously once fulfilled, as React Flight does, and holds the
 * component behind a gate when the history hydrates it late. It records the
 * server text, the first client render, React's hydration errors, how often
 * hydrating rendered the component, whether the HTML below it survived, the text
 * after every event, the hook's `queryFn` calls and every other logged error.
 *
 * Limits. A query that is not in any boundary's `state` reads the cache on
 * both sides, as before, so it can still mismatch when a late boundary
 * hydrates after its data arrived. `hydrate()` called without a boundary is
 * not covered: recording what was hydrated would be a `query-core` change.
 * Errored queries, `initialData`, `useInfiniteQuery` and a query the client
 * cache already held are not generated. A
 * Suspense hook waits for a pending query, so it shows the settled data on
 * both sides; when that data is replaced before the hook hydrates it still
 * mismatches, and that history is not generated. `preact-query` is not
 * covered.
 */
import { oracleProperty, pass } from '@tanstack/oracles'
import * as fc from 'fast-check'
import * as React from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { vi } from 'vitest'
import {
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  dehydrate,
  noop,
  useQueries,
  useQuery,
  useSuspenseQuery,
} from '..'
import { setIsServer } from './utils'
import type { Observation, Verdict } from '@tanstack/oracles'
import type { DehydratedState } from '..'

// HISTORIES

type CacheEvent = 'settle' | 'setData' | 'fetch' | 'invalidate' | 'age'

interface History {
  /** `hydrate` renders on the server and hydrates; `navigate` only renders on the client. */
  mode: 'hydrate' | 'navigate'
  hook: 'useQuery' | 'useQueries' | 'useSuspenseQuery'
  /** `staleTime` of a minute, or of zero. */
  fresh: boolean
  select: boolean
  enabled: boolean
  placeholder: boolean
  /** The query at `dehydrate()`: pending with its promise streamed, or holding data. */
  dehydrated: 'pending' | 'data'
  /** The streamed promise settled before the server rendered the component. */
  settledOnServer: boolean
  /** The streamed promise settled before the client's boundary rendered. */
  settledBeforeBoundary: boolean
  /** Two minutes pass between the server render and the client's boundary, as when the HTML is cached. */
  aged: boolean
  /** The component hydrates after the events, not in the same pass as the boundary. */
  late: boolean
  events: ReadonlyArray<CacheEvent>
  /**
   * Where the query is carried: by no boundary at all, by the boundary right
   * above the component, or by one with another, empty boundary inside it.
   */
  boundary: 'none' | 'direct' | 'nested'
  /** The data crosses through `serializeData` and `deserializeData`. */
  serialized: boolean
  /** The component reads and prints only `data`, or its statuses too. */
  reads: 'data' | 'everything'
}

const cacheEvent = fc.constantFrom<CacheEvent>(
  'settle',
  'setData',
  'fetch',
  'invalidate',
  'age',
)

const arbitrary: fc.Arbitrary<History> = fc.record({
  mode: fc.constantFrom<History['mode']>('hydrate', 'navigate'),
  hook: fc.constantFrom<History['hook']>(
    'useQuery',
    'useQueries',
    'useSuspenseQuery',
  ),
  fresh: fc.boolean(),
  select: fc.boolean(),
  enabled: fc.boolean(),
  placeholder: fc.boolean(),
  dehydrated: fc.constantFrom<History['dehydrated']>('pending', 'data'),
  settledOnServer: fc.boolean(),
  settledBeforeBoundary: fc.boolean(),
  aged: fc.boolean(),
  late: fc.boolean(),
  events: fc.array(cacheEvent, { maxLength: 4 }),
  boundary: fc.constantFrom<History['boundary']>('none', 'direct', 'nested'),
  serialized: fc.boolean(),
  reads: fc.constantFrom<History['reads']>('data', 'everything'),
})

// The plan is the history with its illegal parts removed. A Suspense hook
// takes no `enabled` or `placeholderData`, treats its data as fresh, and waits
// for a pending query: the history settles that promise before either side
// renders, and moves nothing else before the hook hydrates. A promise settles
// once, and only a pending query has one. Without a server there is nothing to
// settle there and nothing to hydrate late.
function resolve(history: History): History {
  const suspense = history.hook === 'useSuspenseQuery'
  const hydrating = history.mode === 'hydrate'
  // Without a boundary nothing is dehydrated, so there is no promise, and a
  // Suspense hook would wait forever: it always gets a boundary.
  const boundary =
    suspense && history.boundary === 'none' ? 'direct' : history.boundary
  const hasPromise = boundary !== 'none' && history.dehydrated === 'pending'
  const waits = suspense && hasPromise
  const settledBeforeBoundary =
    hasPromise && (waits || history.settledBeforeBoundary)
  let settles = hasPromise && !settledBeforeBoundary ? 1 : 0
  return {
    ...history,
    boundary,
    serialized: boundary !== 'none' && history.serialized,
    fresh: suspense || history.fresh,
    enabled: suspense || history.enabled,
    placeholder: !suspense && history.placeholder,
    settledOnServer:
      hasPromise && hydrating && (waits || history.settledOnServer),
    settledBeforeBoundary,
    aged: boundary !== 'none' && history.aged,
    late: hydrating && history.late && !waits,
    events: history.events.filter(
      (event) => event !== 'settle' || settles-- > 0,
    ),
  }
}

const movedBeforeHydration = 'the cache moved before the component hydrated'
const settledBeforeBoundary = 'the promise settled before the boundary hydrated'
const settledOnServer = 'the promise settled before the server rendered'
const settledBeforeNavigation =
  'the promise settled before a client-side render'
const carriedByOuterBoundary = 'an outer boundary carries the query'
const noBoundary = 'no boundary carries the query'
const deserialized = 'the data is deserialized'
const wentStale = 'fresh data went stale before the component hydrated'
const unchanged = 'nothing the component reads changed before it hydrated'
const unreadChange =
  'fresh data went stale before a component that only reads the data hydrated'

function reached(plan: History): Array<string> {
  const hydrating = plan.mode === 'hydrate'
  const carriesData = plan.dehydrated === 'data' || plan.settledBeforeBoundary
  const movedTo = plan.late ? plan.events : []
  const goesStale =
    hydrating &&
    plan.boundary !== 'none' &&
    plan.fresh &&
    plan.enabled &&
    carriesData &&
    (plan.aged || movedTo.includes('age'))
  const isUnchanged = hydrating && readsTheSame(model(plan))
  return [
    ...(plan.late && plan.events.length > 0 ? [movedBeforeHydration] : []),
    ...(hydrating && plan.settledBeforeBoundary ? [settledBeforeBoundary] : []),
    ...(plan.settledOnServer ? [settledOnServer] : []),
    ...(!hydrating && plan.settledBeforeBoundary
      ? [settledBeforeNavigation]
      : []),
    ...(hydrating && plan.boundary === 'nested'
      ? [carriedByOuterBoundary]
      : []),
    ...(plan.boundary === 'none' ? [noBoundary] : []),
    ...(hydrating && plan.serialized ? [deserialized] : []),
    ...(goesStale ? [wentStale] : []),
    ...(isUnchanged ? [unchanged] : []),
    ...(isUnchanged && goesStale && plan.reads === 'data'
      ? [unreadChange]
      : []),
  ]
}

const histories = {
  arbitrary,
  runs: 40,
  fixedSeeds: [20261125],
  states: [
    movedBeforeHydration,
    settledBeforeBoundary,
    settledOnServer,
    settledBeforeNavigation,
    carriedByOuterBoundary,
    noBoundary,
    deserialized,
    wentStale,
    unchanged,
    unreadChange,
  ],
  constructed: [
    {
      // DogPawHat/react-query-trpc-test: the promise settles while the
      // component waits behind a Suspense boundary that hydrates a second later.
      name: 'the streamed promise settles before a late component hydrates',
      enters: [movedBeforeHydration],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'direct',
        hook: 'useQuery',
        enabled: true,
        placeholder: false,
        dehydrated: 'pending',
        settledOnServer: false,
        settledBeforeBoundary: false,
        late: true,
        events: ['settle'],
      }),
    },
    {
      // #4690: no promise at all, the data is replaced before the component hydrates.
      name: 'the data is replaced before a late component hydrates',
      enters: [movedBeforeHydration],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'direct',
        hook: generated.hook === 'useQueries' ? 'useQueries' : 'useQuery',
        dehydrated: 'data',
        late: true,
        events: ['setData', ...generated.events.slice(0, 3)],
      }),
    },
    {
      // #9399: `hydrate()` reads the settled promise synchronously.
      name: 'the streamed promise settles before the boundary hydrates',
      enters: [settledBeforeBoundary],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'direct',
        hook: generated.hook === 'useQueries' ? 'useQueries' : 'useQuery',
        dehydrated: 'pending',
        settledOnServer: false,
        settledBeforeBoundary: true,
      }),
    },
    {
      name: 'the streamed promise settles before the server renders',
      enters: [settledOnServer],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'direct',
        hook: generated.hook === 'useQueries' ? 'useQueries' : 'useQuery',
        dehydrated: 'pending',
        settledOnServer: true,
      }),
    },
    {
      name: 'the streamed promise settles before a client-side render',
      enters: [settledBeforeNavigation],
      build: (generated: History): History => ({
        ...generated,
        mode: 'navigate',
        boundary: 'direct',
        hook: generated.hook === 'useQueries' ? 'useQueries' : 'useQuery',
        dehydrated: 'pending',
        settledBeforeBoundary: true,
      }),
    },
    {
      name: 'an outer boundary carries data that is replaced before a late component hydrates',
      enters: [carriedByOuterBoundary, deserialized, movedBeforeHydration],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'nested',
        serialized: true,
        hook: generated.hook === 'useQueries' ? 'useQueries' : 'useQuery',
        dehydrated: 'data',
        late: true,
        events: ['setData', ...generated.events.slice(0, 3)],
      }),
    },
    {
      name: 'a serialized promise settles before a late component hydrates',
      enters: [deserialized, movedBeforeHydration],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'direct',
        serialized: true,
        hook: generated.hook === 'useQueries' ? 'useQueries' : 'useQuery',
        dehydrated: 'pending',
        settledOnServer: false,
        settledBeforeBoundary: false,
        late: true,
        events: ['settle'],
      }),
    },
    {
      // Cached HTML: the page hydrates long after the server rendered it.
      name: 'the data goes stale before the page hydrates',
      enters: [wentStale],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'direct',
        fresh: true,
        enabled: true,
        dehydrated: 'data',
        aged: true,
        late: false,
        reads: 'everything',
      }),
    },
    {
      name: 'the data goes stale before a late component hydrates',
      enters: [wentStale, movedBeforeHydration],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'direct',
        fresh: true,
        enabled: true,
        dehydrated: 'data',
        aged: false,
        late: true,
        events: ['age'],
      }),
    },
    {
      // #9642: a Suspense hook shows the streamed data on both sides.
      name: 'streamed data goes stale before a Suspense hook hydrates',
      enters: [wentStale, settledBeforeBoundary, settledOnServer],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'direct',
        hook: 'useSuspenseQuery',
        dehydrated: 'pending',
        aged: true,
      }),
    },
    {
      name: 'the page hydrates and nothing changed',
      enters: [unchanged],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'direct',
        fresh: true,
        dehydrated: 'data',
        aged: false,
        late: false,
      }),
    },
    {
      // Cached HTML again, but the refetch it causes is nothing the component shows.
      name: 'the data goes stale before a component that only reads the data hydrates',
      enters: [unchanged, unreadChange, wentStale],
      build: (generated: History): History => ({
        ...generated,
        mode: 'hydrate',
        boundary: 'direct',
        fresh: true,
        enabled: true,
        dehydrated: 'data',
        aged: true,
        late: false,
        reads: 'data',
      }),
    },
    {
      name: 'a component without a boundary',
      enters: [noBoundary],
      build: (generated: History): History => ({
        ...generated,
        boundary: 'none',
        hook: generated.hook === 'useQueries' ? 'useQueries' : 'useQuery',
      }),
    },
  ],
}

// MODEL

const dehydratedData = 'dehydrated'
const settledData = 'settled'
const writtenData = 'written'
const placeholderData = 'placeholder'
const selected = (data: string) => `selected ${data}`

/** The model's record of one query. It combines `data`, `fetchStatus`, `isInvalidated` and the age of `dataUpdatedAt` of the query state. */
interface CacheRecord {
  data: string | undefined
  fetching: boolean
  invalidated: boolean
  /** The data is older than a `staleTime` of a minute. */
  old: boolean
}

/** What the component prints for a result: data, status, fetch status, and whether the data is a placeholder. */
function shown(
  data: string | undefined,
  status: string,
  fetchStatus: string,
  isPlaceholderData: boolean,
): string {
  return `${data ?? 'no data'} | ${status} | ${fetchStatus}${isPlaceholderData ? ' | placeholder' : ''}`
}

// A hook shows the cached data, or its placeholder while there is none, passed
// through `select`. Placeholder data counts as success.
function render(record: CacheRecord, plan: History): string {
  const isPlaceholderData = record.data === undefined && plan.placeholder
  const raw = isPlaceholderData ? placeholderData : record.data
  const data = raw !== undefined && plan.select ? selected(raw) : raw
  if (plan.reads === 'data') return data ?? 'no data'
  return shown(
    data,
    raw === undefined ? 'pending' : 'success',
    record.fetching ? 'fetching' : 'idle',
    isPlaceholderData,
  )
}

// Mounting starts a fetch when the hook is enabled, nothing is in flight, and
// the data is missing, stale or invalidated. A hook reports that fetch from
// its first render, before it has mounted.
function mount(
  record: CacheRecord,
  plan: History,
): { record: CacheRecord; fetches: number } {
  const starts =
    plan.enabled &&
    !record.fetching &&
    (record.data === undefined ||
      !plan.fresh ||
      record.old ||
      record.invalidated)
  return {
    record: starts ? { ...record, fetching: true } : record,
    fetches: starts ? 1 : 0,
  }
}

// One rule per event. A settled promise or a write replaces the data and makes
// it valid and new again; time makes the data old and fetches nothing; only the settled promise ends the fetch that carried it. A
// fetch joins the one in flight. Invalidating marks the data and fetches
// nothing by itself.
function step(record: CacheRecord, event: CacheEvent): CacheRecord {
  switch (event) {
    case 'settle':
      return {
        data: settledData,
        fetching: false,
        invalidated: false,
        old: false,
      }
    case 'setData':
      return { ...record, data: writtenData, invalidated: false, old: false }
    case 'fetch':
      return { ...record, fetching: true }
    case 'invalidate':
      return { ...record, invalidated: true }
    case 'age':
      return { ...record, old: true }
  }
}

interface Expected {
  /** The result for the dehydrated state: owed by the server HTML and the first hydration render. */
  dehydrated: string
  /** The result for the client cache when the component first renders. */
  cacheAtFirstRender: string
  /** The result after the component mounted and every event ran. */
  afterEvents: string
  /** How often the hook's own `queryFn` runs on the client. */
  fetches: number
}

/** Nothing the component reads differs between the dehydrated state and the client cache. */
const readsTheSame = (expected: Expected) =>
  expected.dehydrated === expected.cacheAtFirstRender

function model(plan: History): Expected {
  // Without a boundary the cache starts empty on both sides.
  const valid = { invalidated: false, old: false }
  const atDehydration: CacheRecord =
    plan.boundary === 'none'
      ? { data: undefined, fetching: false, ...valid }
      : plan.dehydrated === 'data'
        ? { data: dehydratedData, fetching: false, ...valid }
        : { data: undefined, fetching: true, ...valid }
  let record = plan.settledBeforeBoundary
    ? step(atDehydration, 'settle')
    : atDehydration
  // Data that settled before the boundary rendered is as old as the dehydrated
  // state that streamed it.
  if (plan.aged) record = step(record, 'age')
  // A Suspense hook renders nothing until a pending query has its data, so
  // what it shows for the dehydrated state is that query settled.
  const waits =
    plan.hook === 'useSuspenseQuery' && plan.dehydrated === 'pending'
  const seen = waits ? step(atDehydration, 'settle') : atDehydration
  if (plan.late) record = plan.events.reduce(step, record)
  const mounted = mount(record, plan)
  return {
    dehydrated: render(mount(seen, plan).record, plan),
    cacheAtFirstRender: render(mounted.record, plan),
    afterEvents: render(
      plan.late ? mounted.record : plan.events.reduce(step, mounted.record),
      plan,
    ),
    fetches: mounted.fetches,
  }
}

// DRIVER

const queryKey = ['oracle']

// The data is an object, so that a copy of it is not the same data: a selector
// and `deserializeData` return a new object for every call.
interface Data {
  text: string
}
const dataOf = (text: string): Data => ({ text })
const placeholderObject = dataOf(placeholderData)
const selectData = (data: Data) => dataOf(selected(data.text))
const wrap = (data: Data) => ({ wrapped: data.text })
const unwrap = (data: { wrapped: string }) => dataOf(data.wrapped)
const never = () => new Promise<Data>(noop)

/** A promise as React Flight delivers it: once fulfilled, `then` calls back synchronously. */
function streamedPromise(serialized: boolean) {
  const data = dataOf(settledData)
  const value = serialized ? wrap(data) : data
  let settled = false
  const waiting: Array<(value: unknown) => void> = []
  const promise = {
    then(onFulfilled?: (value: unknown) => unknown) {
      if (settled) onFulfilled?.(value)
      else if (onFulfilled) waiting.push(onFulfilled)
    },
  } as unknown as Promise<Data>
  return {
    promise,
    settle: () => {
      settled = true
      waiting.splice(0).forEach((onFulfilled) => onFulfilled(value))
    },
  }
}

const serverPart = 'part from the server'
const firstLine = (value: unknown) =>
  String(value instanceof Error ? value.message : value).split('\n')[0]!

async function driver(
  plan: History,
  observe: (checkpoint: string, value: unknown) => void,
) {
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  const previousActEnvironment = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = true
  const realNow = Date.now
  let elapsed = 0
  const clock = vi
    .spyOn(Date, 'now')
    .mockImplementation(() => realNow() + elapsed)
  const age = () => void (elapsed += 120_000)
  const hydrationErrors: Array<string> = []
  const otherErrors: Array<string> = []
  const consoleError = vi
    .spyOn(console, 'error')
    .mockImplementation((...args) => {
      const message = firstLine(args[0])
      ;(/hydrat/i.test(message) ? hydrationErrors : otherErrors).push(message)
    })
  // Notifications are scheduled with a zero timeout, so one turn of the timer
  // queue delivers everything the last step caused.
  const settle = () =>
    React.act(async () => {
      await new Promise((done) => setTimeout(done, 0))
    })

  const renders: Array<string> = []
  let fetches = 0
  const options = {
    queryKey,
    queryFn: () => {
      fetches++
      return never()
    },
    staleTime: plan.fresh ? 60_000 : 0,
    select: plan.select ? selectData : undefined,
  }
  const hooks = {
    useQuery: () =>
      useQuery({
        ...options,
        enabled: plan.enabled,
        placeholderData: plan.placeholder ? placeholderObject : undefined,
      }),
    useQueries: () =>
      useQueries({
        queries: [
          {
            ...options,
            enabled: plan.enabled,
            placeholderData: plan.placeholder ? placeholderObject : undefined,
          },
        ],
      })[0],
    useSuspenseQuery: () => useSuspenseQuery(options),
  }
  const useResult = hooks[plan.hook]
  function Component() {
    const result = useResult()
    const text =
      plan.reads === 'data'
        ? (result.data?.text ?? 'no data')
        : shown(
            result.data?.text,
            result.status,
            result.fetchStatus,
            result.isPlaceholderData,
          )
    renders.push(text)
    return (
      <>
        <div>{text}</div>
        <React.Suspense fallback="part is loading">
          <Part />
        </React.Suspense>
      </>
    )
  }
  // A code-split part. The server has its code, and the browser never loads it,
  // so it stays the HTML of the server until something discards that.
  let hasPart = true
  const partCode = new Promise<never>(noop)
  function Part() {
    if (!hasPart) throw partCode
    return <p>{serverPart}</p>
  }
  // The gate keeps the component from hydrating until the history opens it,
  // as a Suspense boundary that React has not reached yet does.
  let open = !plan.late
  let openGate!: () => void
  const gate = new Promise<void>((done) => (openGate = done))
  function Gate({ children }: { children: React.ReactNode }) {
    if (!open) throw gate
    return children
  }
  const boundaryOptions = plan.serialized
    ? { defaultOptions: { deserializeData: unwrap } }
    : undefined
  const carried = (state: DehydratedState, children: React.ReactNode) =>
    plan.boundary === 'none' ? (
      children
    ) : (
      <HydrationBoundary state={state} options={boundaryOptions}>
        {plan.boundary === 'nested' ? (
          <HydrationBoundary state={{ mutations: [], queries: [] }}>
            {children}
          </HydrationBoundary>
        ) : (
          children
        )}
      </HydrationBoundary>
    )
  const tree = (
    client: QueryClient,
    state: DehydratedState,
    gated: boolean,
  ) => (
    <QueryClientProvider client={client}>
      {carried(
        state,
        <React.Suspense fallback={null}>
          {gated ? (
            <Gate>
              <Component />
            </Gate>
          ) : (
            <Component />
          )}
        </React.Suspense>,
      )}
    </QueryClientProvider>
  )

  // The server prefetches, and dehydrates at once: the state crosses as JSON
  // and the promise as its own stream, once to the server render and once to
  // the browser.
  setIsServer(true)
  const prefetchClient = new QueryClient()
  if (plan.boundary === 'none') {
    // Nothing is prefetched, so nothing is dehydrated.
  } else if (plan.dehydrated === 'data') {
    prefetchClient.setQueryData(queryKey, dataOf(dehydratedData))
  } else {
    void prefetchClient.query({ queryKey, queryFn: never }).catch(noop)
  }
  const serialized = JSON.stringify(
    dehydrate(prefetchClient, {
      shouldDehydrateQuery: () => true,
      serializeData: plan.serialized ? wrap : undefined,
    }),
  )
  const delivered = (promise: Promise<Data>): DehydratedState => {
    const state: DehydratedState = JSON.parse(serialized)
    return {
      ...state,
      queries: state.queries.map((query) => ({
        ...query,
        ...(plan.dehydrated === 'pending' && { promise }),
      })),
    }
  }

  const container = document.createElement('div')
  const text = () => container.querySelector('div')?.textContent ?? ''
  const serverClient = new QueryClient()
  const client = new QueryClient()
  const stream = streamedPromise(plan.serialized)
  let root: { unmount: () => void } | undefined
  try {
    if (plan.mode === 'hydrate') {
      const serverStream = streamedPromise(plan.serialized)
      if (plan.settledOnServer) serverStream.settle()
      container.innerHTML = renderToString(
        tree(serverClient, delivered(serverStream.promise), false),
      )
      observe('server HTML', text())
      renders.length = 0
    }
    setIsServer(false)
    hasPart = false
    if (plan.aged) age()

    const events: Record<CacheEvent, () => void> = {
      settle: stream.settle,
      setData: () => void client.setQueryData(queryKey, dataOf(writtenData)),
      fetch: () => void client.query({ queryKey, queryFn: never }).catch(noop),
      invalidate: () =>
        void client.invalidateQueries({ queryKey, refetchType: 'none' }),
      age,
    }
    const run = async () => {
      for (const event of plan.events) {
        events[event]()
        await settle()
      }
    }

    if (plan.settledBeforeBoundary) stream.settle()
    const element = tree(client, delivered(stream.promise), true)
    await React.act(async () => {
      if (plan.mode === 'hydrate') {
        root = hydrateRoot(container, element, {
          onRecoverableError: (error) => hydrationErrors.push(firstLine(error)),
        })
      } else {
        const created = createRoot(container)
        created.render(element)
        root = created
      }
    })
    if (plan.late) {
      await run()
      open = true
      await React.act(async () => openGate())
    }
    await settle()
    observe('first client render', renders[0])
    observe('hydration errors', [...hydrationErrors])
    observe('renders', renders.length)
    observe('part below', container.querySelector('p')?.textContent ?? 'gone')
    if (!plan.late) await run()
    await settle()
    observe('after events', text())
    observe('fetches', fetches)
    observe('other errors', [...otherErrors])
  } finally {
    setIsServer(false)
    await React.act(async () => root?.unmount())
    client.clear()
    serverClient.clear()
    consoleError.mockRestore()
    clock.mockRestore()
    environment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment
  }
}

// CHECK

const valueAt = (trace: ReadonlyArray<Observation>, checkpoint: string) =>
  trace.find((observation) => observation.checkpoint === checkpoint)?.value

const replace =
  (...corrupted: ReadonlyArray<[checkpoint: string, value: unknown]>) =>
  (trace: ReadonlyArray<Observation>) =>
    trace.map((observation) => {
      const found = corrupted.find(
        ([checkpoint]) => checkpoint === observation.checkpoint,
      )
      return found ? { ...observation, value: found[1] } : observation
    })

function compare(
  trace: ReadonlyArray<Observation>,
  law: string,
  checkpoint: string,
  expected: unknown,
): Verdict | undefined {
  const actual = valueAt(trace, checkpoint)
  return JSON.stringify(actual) === JSON.stringify(expected)
    ? undefined
    : {
        kind: 'violation',
        checkpoint,
        law,
        difference: `${checkpoint}: observed ${JSON.stringify(actual)}, owed ${JSON.stringify(expected)}`,
        values: { actual, expected },
      }
}

const shared = { histories, resolve, reached, model, driver, timeout: 60_000 }
const decision = 'Decision by Ciarán Curley (GitHub DogPawHat), 2026-11-25'
const staleReview =
  'Ephem, https://github.com/TanStack/query/pull/9968#discussion_r3063549929'
const reproduction =
  'the streamed promise settles before a late component hydrates'

const cachedPage = 'the data goes stale before the page hydrates'

const agrees = 'hydration agrees with the server'
oracleProperty({
  ...shared,
  id: 'react-query/hydration/agrees-with-the-server',
  owns: [
    'src/useBaseQuery.ts#useBaseQuery',
    'src/useQueries.ts#useQueries',
    'src/HydrationBoundary.tsx#HydrationBoundary',
  ],
  law: {
    statement:
      'For every query in a HydrationBoundary state, every hook and option set, every ordering of cache events and however much time passes in between, the first hydration render equals the server HTML and React reports no hydration error. Data that was not stale when the server rendered renders as not stale, even when it is by now.',
    authority: `react.dev, useSyncExternalStore: "The server snapshot must be the same between the client and the server". TanStack/query#4690: "useSyncExternalStore should have a correct/frozen getServerSnapshot". ${staleReview}: "the first render needs to match the render on the server", and for data that went stale since, "Do the first render as if it's not stale to avoid hydration mismatches".`,
    limits:
      'Compares the text of one component. Queries outside every boundary state, hydrate() without a boundary, errored queries, initialData, useInfiniteQuery, inner boundaries that carry queries of their own and queries the client cache already held are not generated. The data of a Suspense hook being replaced before it hydrates mismatches, and is not generated either. Time passes in steps of two minutes, against a staleTime of one.',
  },
  // The server text and the first client render are two observations of
  // production, so this law holds even where the model is wrong about both.
  check: (plan, trace) =>
    plan.mode === 'navigate' || plan.boundary === 'none'
      ? pass
      : (compare(
          trace,
          agrees,
          'first client render',
          valueAt(trace, 'server HTML'),
        ) ??
        compare(trace, agrees, 'hydration errors', []) ??
        pass),
  calibrations: [
    {
      name: 'the first hydration render shows the settled data',
      law: agrees,
      history: { constructed: reproduction },
      corrupt: replace([
        'first client render',
        shown(settledData, 'success', 'idle', false),
      ]),
    },
    {
      name: 'React reports a hydration error',
      law: agrees,
      history: { constructed: reproduction },
      corrupt: replace(['hydration errors', ['Hydration failed']]),
    },
    {
      name: 'the first hydration render shows the refetch of data that went stale',
      law: agrees,
      history: { constructed: cachedPage },
      corrupt: (trace, plan) =>
        replace(['first client render', model(plan).cacheAtFirstRender])(trace),
    },
  ],
})

const decided = 'the dehydrated state decides'
oracleProperty({
  ...shared,
  id: 'react-query/hydration/decided-by-the-dehydrated-state',
  owns: [
    'src/useBaseQuery.ts#useBaseQuery',
    'src/useQueries.ts#useQueries',
    'src/HydrationBoundary.tsx#HydrationBoundary',
  ],
  law: {
    statement:
      'For every query in a HydrationBoundary state, the server HTML and the first hydration render show the result for the query as dehydrate() saw it, whether or not its streamed promise has settled on either side.',
    authority: `${decision}: the server renders a streamed pending query as pending even when its data arrived before the component rendered, because getServerSnapshot must return the same data on both sides; a component that wants the data in its HTML uses Suspense. TanStack/query#9399, Ephem: "treating all useQuery as pending during SSR+hydration if that query was hydrated via a promise".`,
    limits:
      'The dehydrated state is pending with a streamed promise, or data. A Suspense hook waits for a pending query, so for it the state is that query settled, and its promise settles before either side renders.',
  },
  check: (plan, trace, expected) =>
    plan.mode === 'navigate' || plan.boundary === 'none'
      ? pass
      : (compare(trace, decided, 'server HTML', expected.dehydrated) ??
        compare(trace, decided, 'first client render', expected.dehydrated) ??
        pass),
  calibrations: [
    {
      name: 'the server and the client both render the settled data',
      law: decided,
      history: { constructed: reproduction },
      corrupt: replace(
        ['server HTML', shown(settledData, 'success', 'idle', false)],
        ['first client render', shown(settledData, 'success', 'idle', false)],
      ),
    },
  ],
})

const catchesUp = 'the client catches up'
oracleProperty({
  ...shared,
  id: 'react-query/hydration/catches-up',
  owns: [
    'src/useBaseQuery.ts#useBaseQuery',
    'src/useQueries.ts#useQueries',
    'src/HydrationBoundary.tsx#HydrationBoundary',
  ],
  law: {
    statement:
      'For every history, once the component has mounted and every event has run, it shows the result for the client cache, and its queryFn has run once when mounting started a fetch and never otherwise.',
    authority: `TanStack/query#9399, Ephem: "That would have pending but the getSnapshot would have success and React would patch things up correctly." ${staleReview}: "Still trigger a refetch and update the query _after_ the first render". ${decision}: hydrating from the dehydrated state starts no fetch that reading the cache would not start.`,
    limits:
      'The text is read after the notifications of each event were delivered, so a wrong render in between is not seen. Fetches never complete, except the streamed promise.',
  },
  check: (_plan, trace, expected) =>
    compare(trace, catchesUp, 'after events', expected.afterEvents) ??
    compare(trace, catchesUp, 'fetches', expected.fetches) ??
    pass,
  calibrations: [
    {
      name: 'the component keeps showing the dehydrated state',
      law: catchesUp,
      history: { constructed: reproduction },
      corrupt: (trace, plan) =>
        replace(['after events', model(plan).dehydrated])(trace),
    },
    {
      name: 'hydrating starts a fetch of its own',
      law: catchesUp,
      history: { constructed: reproduction },
      corrupt: (trace, plan) =>
        replace(['fetches', model(plan).fetches + 1])(trace),
    },
    {
      name: 'data that went stale is not refetched',
      law: catchesUp,
      history: { constructed: cachedPage },
      corrupt: replace(['fetches', 0]),
    },
  ],
})

const once = 'hydrating renders once when nothing changed'
const unchangedPage = 'the page hydrates and nothing changed'
oracleProperty({
  ...shared,
  id: 'react-query/hydration/renders-once',
  owns: [
    'src/useBaseQuery.ts#useBaseQuery',
    'src/useQueries.ts#useQueries',
    'src/HydrationBoundary.tsx#HydrationBoundary',
  ],
  law: {
    statement:
      'For every history that hydrates, when everything the component reads is the same for the dehydrated state and for the client cache, hydrating renders the component once and keeps the server HTML of a Suspense boundary below it that cannot hydrate yet. A change of something the component does not read, such as a refetch it does not show, is no reason to render.',
    authority:
      'Decision by Ciarán Curley (GitHub DogPawHat), 2026-12-25, after the review of TanStack/query#12766 by Manuel Schiller. notifyOnChangeProps JSDoc: "By default, adapters that track property reads notify listeners when a tracked property changes."',
    limits:
      'The part below never gets its code in the browser. The component reads only the data, or the data and its statuses; notifyOnChangeProps is not generated. When something it reads did change, the component has to render again, and the HTML below it may be lost.',
  },
  check: (plan, trace, expected) =>
    plan.mode === 'navigate' || !readsTheSame(expected)
      ? pass
      : (compare(trace, once, 'renders', 1) ??
        compare(trace, once, 'part below', serverPart) ??
        pass),
  calibrations: [
    {
      name: 'the component renders again after hydration',
      law: once,
      history: { constructed: unchangedPage },
      corrupt: replace(['renders', 2]),
    },
    {
      name: 'React discards the server HTML below the component',
      law: once,
      history: { constructed: unchangedPage },
      corrupt: replace(['part below', 'gone']),
    },
  ],
})

const outside = 'outside hydration the cache decides'
oracleProperty({
  ...shared,
  id: 'react-query/hydration/outside-hydration',
  owns: [
    'src/useBaseQuery.ts#useBaseQuery',
    'src/useQueries.ts#useQueries',
    'src/HydrationBoundary.tsx#HydrationBoundary',
  ],
  law: {
    statement:
      'For every client-side render under a HydrationBoundary state, the first render shows the result for the client cache, which holds the streamed data when its promise settled before the boundary rendered.',
    authority:
      'HydrationBoundary JSDoc: "New queries are hydrated into the cache during render". HydrationBoundary.test.tsx, "should hydrate queries to the cache on context". hydration.ts: "If the query was pending at the moment of dehydration, but resolved to have data before hydration, we can assume the query should be hydrated as successful."',
    limits: 'The boundary is new and the client cache starts empty.',
  },
  check: (plan, trace, expected) =>
    plan.mode === 'hydrate' || plan.boundary === 'none'
      ? pass
      : (compare(
          trace,
          outside,
          'first client render',
          expected.cacheAtFirstRender,
        ) ?? pass),
  calibrations: [
    {
      name: 'a client-side render shows the dehydrated state',
      law: outside,
      history: {
        constructed: 'the streamed promise settles before a client-side render',
      },
      corrupt: (trace, plan) =>
        replace(['first client render', model(plan).dehydrated])(trace),
    },
  ],
})

const quiet = 'nothing logs an error'
oracleProperty({
  ...shared,
  id: 'react-query/hydration/no-errors',
  owns: [
    'src/useBaseQuery.ts#useBaseQuery',
    'src/useQueries.ts#useQueries',
    'src/HydrationBoundary.tsx#HydrationBoundary',
  ],
  law: {
    statement:
      'For every history, rendering on the server, hydrating and running the events logs no error other than a hydration error, which the first law judges.',
    authority:
      'react.dev, useSyncExternalStore: "The result of getServerSnapshot should be cached to avoid an infinite loop", which React reports with console.error. useQuery returns a result for valid options and does not throw.',
    limits: 'Reads console.error only. A thrown error ends the history.',
  },
  check: (_plan, trace) => compare(trace, quiet, 'other errors', []) ?? pass,
  calibrations: [
    {
      name: 'React reports a server snapshot that is not cached',
      law: quiet,
      history: { constructed: reproduction },
      corrupt: replace([
        'other errors',
        ['The result of getServerSnapshot should be cached'],
      ]),
    },
  ],
})
