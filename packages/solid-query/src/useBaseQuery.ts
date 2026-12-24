import { hydrate, noop, shouldThrowError } from '@tanstack/query-core'
import {
  createMemo,
  createProjection,
  createRenderEffect,
  createSignal,
  isHydrating,
  isPending as isValuePending,
  onCleanup,
  resolve,
  runWithOwner,
  untrack,
} from 'solid-js'
import { takeHydrationValue } from '@solidjs/web'
import { HYDRATION_KEY_PREFIX, useQueryClient } from './QueryClientProvider'
import { useIsRestoring } from './isRestoring'
import type { UseBaseQueryOptions, UseBaseQueryResult } from './types'
import type { Accessor } from 'solid-js'
import type { QueryClient } from './QueryClient'
import type {
  DefaultedQueryObserverOptions,
  Query,
  QueryCacheNotifyEvent,
  QueryKey,
  QueryObserver,
  QueryObserverResult,
  QueryState,
} from '@tanstack/query-core'

const isServer = typeof window === 'undefined'

/**
 * A read of a pending-idle query (disabled, or reset with nothing in flight)
 * has no value and nothing to wait on. Parking the reader on a thenable that
 * never settles suspends it into the nearest `<Loading>` boundary until the
 * query actually starts fetching (enabling it, a refetch, a cache write) —
 * at which point the version bump re-runs the compute and the superseded
 * in-flight is ignored by the engine.
 *
 * Deliberately not a native promise: a shared never-settling promise retains
 * every `then` callback the engine registers on it, so each disposed owner
 * that parked here would leak. This inert thenable discards its callbacks
 * instead — the same shape as Solid's own `CLIENT_HOLE`.
 */
const NEVER: Promise<never> = Object.freeze({
  then: () => NEVER,
  catch: () => NEVER,
  finally: () => NEVER,
}) as unknown as Promise<never>

/** The scalar half of QueryState — `data` flows through the async node, not here. */
type MetaState = Omit<QueryState<unknown, unknown>, 'data' | 'fetchMeta'>

/**
 * A cache entry in Solid's hydration registry, serialized by the
 * provider under `sq:<queryHash>` — see `serializeCacheOnServer`.
 */
interface HydratedEntry {
  data: unknown
  t: number
}

/**
 * Copies the scalar fields of a query's state, leaving out `data` and `fetchMeta`.
 * @param state - The query state to copy from.
 * @returns The scalar metadata.
 */
function metaFrom(state: QueryState<any, any>): MetaState {
  return {
    dataUpdateCount: state.dataUpdateCount,
    dataUpdatedAt: state.dataUpdatedAt,
    error: state.error,
    errorUpdateCount: state.errorUpdateCount,
    errorUpdatedAt: state.errorUpdatedAt,
    fetchFailureCount: state.fetchFailureCount,
    fetchFailureReason: state.fetchFailureReason,
    fetchStatus: state.fetchStatus,
    isInvalidated: state.isInvalidated,
    status: state.status,
  }
}

/**
 * Internal seam: everything the read layer builds, for hooks that extend
 * the base result (`useInfiniteQuery` pagers ride the same entry).
 */
interface BaseQueryLayer<
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey extends QueryKey,
> {
  result: UseBaseQueryResult<TData, TError>
  observer: QueryObserver<TQueryFnData, TError, TData, TQueryData, TQueryKey>
  /** Version-tracked: reading it subscribes to this query's cache events. */
  query: () => Query<TQueryFnData, TError, TQueryData, TQueryKey>
  defaultedOptions: Accessor<ReturnType<QueryClient['defaultQueryOptions']>>
  isFetching: () => boolean
  status: () => 'pending' | 'error' | 'success'
}

/**
 * Base Query Function that is used to create the query.
 * @param options - A function that returns the query options.
 * @param Observer - The observer class from query-core (`QueryObserver` or
 * `InfiniteQueryObserver`).
 * @param queryClient - A function that returns a custom `QueryClient`. Otherwise, the one from the
 * nearest context is used.
 * @returns The reactive query result.
 */
export function useBaseQuery<
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey extends QueryKey,
>(
  options: Accessor<
    UseBaseQueryOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey>
  >,
  Observer: typeof QueryObserver,
  queryClient?: Accessor<QueryClient>,
): UseBaseQueryResult<TData, TError> {
  return useBaseQueryLayer(options, Observer, queryClient).result
}

/**
 * Builds the read layer behind `useBaseQuery` and exposes its internals to hooks that extend it.
 * @param options - A function that returns the query options.
 * @param Observer - The observer class from query-core (`QueryObserver` or
 * `InfiniteQueryObserver`).
 * @param queryClient - A function that returns a custom `QueryClient`. Otherwise, the one from the
 * nearest context is used.
 * @returns The query result, with the observer, the version-tracked query accessor, the defaulted
 * options, and the `isFetching` and `status` accessors.
 */
export function useBaseQueryLayer<
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey extends QueryKey,
>(
  options: Accessor<
    UseBaseQueryOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey>
  >,
  Observer: typeof QueryObserver,
  queryClient?: Accessor<QueryClient>,
): BaseQueryLayer<TQueryFnData, TError, TData, TQueryData, TQueryKey> {
  const client = createMemo(() => useQueryClient(queryClient?.()))
  const isRestoring = useIsRestoring()

  /**
   * The most recently computed hash, updated on every options compute —
   * including holds, where the memo's committed face still serves the old
   * options. The cache-event filter below must match both: on a key switch
   * the new key's fetch settles *before* the hold commits, so filtering by
   * the committed hash alone drops that settle event and nothing downstream
   * (data recompute, meta projection) ever learns the fetch finished.
   */
  let latestHash: string | undefined
  let latestOptions:
    | DefaultedQueryObserverOptions<
        TQueryFnData,
        TError,
        TData,
        TQueryData,
        TQueryKey
      >
    | undefined
  const defaultedOptions = createMemo(() => {
    const defaulted = client().defaultQueryOptions(options())
    defaulted._optimisticResults = isRestoring() ? 'isRestoring' : 'optimistic'
    if (isServer) {
      defaulted.retry = false
      defaulted.throwOnError = true
    }
    latestHash = defaulted.queryHash
    latestOptions = defaulted
    return defaulted
  })

  /**
   * The observer is a lifecycle/policy engine only. Registering it pins the
   * query against garbage collection, engages mount-fetch policy
   * (`shouldFetchOnMount`), schedules `refetchInterval`, and gates
   * focus/reconnect refetches — all of which live behind observer
   * registration in query-core. Reactivity never touches its notifications
   * or result objects: the listener is a noop, and the reactive layer below
   * derives everything from cache events and fetch promises.
   *
   * `let`, not `const`: a reactive `queryClient` accessor can swap clients
   * mid-life, and the observer must be rebuilt against the new client (see
   * `syncClient` below).
   */
  let observer = untrack(() => new Observer(client(), defaultedOptions()))
  // Fetching and refetching can advance observer.options during a hold.
  let lastAppliedHash = observer.options.queryHash

  createRenderEffect(
    () => defaultedOptions(),
    (opts) => {
      lastAppliedHash = opts.queryHash
      observer.setOptions(opts)
    },
  )

  /**
   * Solid's own "this component is being hydrated" answer, captured at
   * setup. Always false on the server.
   */
  const hydratedMount = isHydrating()

  /**
   * One version signal per hook, bumped by cache events for this query hash.
   * This is the entire subscription model: any state transition on the query
   * (fetch dispatch, settle, invalidation, `setQueryData`, removal) re-runs
   * the derived reads below, which pull fresh state/promises from the cache.
   *
   * `ownedWrite`: a compute that reads through `query()` can itself create
   * the cache entry (`cache.build` → synchronous 'added' event → this
   * write), so the first bump can land inside whatever computation pulled
   * the entry into existence. This is channel-owned state, not that
   * computation's own — the same pattern as the router's per-key version
   * signals.
   */
  const [version, setVersion] = createSignal(0, { ownedWrite: true })
  /**
   * Whether this hook's serialized data entry has been applied to the
   * cache (or was determined not to exist). Non-hydrated mounts are born
   * primed. Gates the pull-model fetch: hydration's takeover recompute can
   * run against a cache the priming hasn't reached yet, and fetching there
   * would race data the stream already delivered. Created on both sides
   * (unread on the server) for hydration id parity.
   */
  const [primed, setPrimed] = createSignal(!hydratedMount, {
    ownedWrite: true,
  })
  /**
   * The cache data when the fetch in flight began. While that fetch runs,
   * data that is no longer this object was written during the fetch (a
   * streamed chunk, a `setQueryData`), so `computeData` shows it instead of
   * holding for the fetch's own answer.
   *
   * Recorded at the fetch's 'fetch' dispatch, before its retryer exists, so
   * `promise` is bound on the first compute that sees the fetch. A fetch
   * this hook never saw start (another caller's fetch on a key the hook
   * switches to or mounts on) records the data current when the hook joins.
   */
  let fetchStart:
    | {
        query: Query<any, any, any, any>
        promise?: Promise<unknown>
        data: unknown
      }
    | undefined
  const onCacheEvent = (event: QueryCacheNotifyEvent) => {
    // Match the last hash applied by the render effect OR the latest
    // computed one without reading a potentially held memo.
    if (
      event.query.queryHash === lastAppliedHash ||
      event.query.queryHash === latestHash
    ) {
      if (event.type === 'updated' && event.action.type === 'fetch') {
        fetchStart = { query: event.query, data: event.query.state.data }
      }
      setVersion((v) => v + 1)
    }
  }

  let observerSub: (() => void) | null = null
  let cacheSub: (() => void) | null = null
  let disposed = false
  /**
   * Set once the mount flow decides the observer should be live — a client
   * swap re-attaches the rebuilt observer iff its predecessor was attached.
   */
  let shouldAttach = false
  let activeClient = untrack(client)
  /**
   * The entry this hook last read at its current hash, and the fallback for
   * `query()` when the cache no longer holds that hash. Removal is the case
   * that needs it: `removeQueries()` (or `clear()`) fires 'removed' for a
   * hash this hook is mounted on, which bumps `version` and re-runs every
   * derived read, and a plain `build()` there would re-create the entry the
   * caller just removed. That resurrection is not passive, since the 'added'
   * entry also re-points the still-live observer, whose mount-fetch policy
   * then refetches and repopulates the key, contrary to `removeQueries`
   * being documented to remove entries instead of refetching them.
   *
   * The removed instance keeps its final state, so reads hold their last
   * value until options change or a real entry returns (`setQueryData`, a
   * refetch, a later mount). That is what the other adapters do: a React
   * observer keeps rendering the removed query's last result while the
   * cache stays empty.
   *
   * Cleared on a client swap, below: the fallback is only meaningful for the
   * cache it was read from.
   */
  let lastQuery: Query<TQueryFnData, TError, TQueryData, TQueryKey> | undefined

  const attach = () => {
    if (!disposed && !observerSub && !untrack(isRestoring)) {
      shouldAttach = true
      observerSub = observer.subscribe(noop)
    }
  }

  /**
   * Idempotent client re-pointing, called from the tracked `query()` read
   * (which every derived compute goes through) rather than a dedicated
   * watcher node — hydration id assignment is positional, so a client-only
   * effect here would shift every downstream id. On a swap the version
   * subscription moves to the new cache and the observer is rebuilt against
   * the new client, so policy fetches and cache events both follow the
   * client the hook is actually reading.
   * @param c - The `QueryClient` the hook currently resolves to.
   */
  const syncClient = (c: QueryClient) => {
    if (isServer || c === activeClient) return
    activeClient = c
    lastQuery = undefined
    cacheSub?.()
    cacheSub = c.getQueryCache().subscribe(onCacheEvent)
    observerSub?.()
    observerSub = null
    observer = new Observer(c, untrack(defaultedOptions))
    if (shouldAttach && !disposed && !untrack(isRestoring)) {
      observerSub = observer.subscribe(noop)
    }
  }

  /**
   * Hydration priming — content-addressed, the Solid Router `query()`
   * pattern. The provider serialized every query this request touched
   * into Solid's hydration registry under `sq:<queryHash>` (raw pre-select
   * data plus `dataUpdatedAt`); here the hook looks its hash up directly
   * and reconstructs the cache entry through query-core `hydrate()`, so
   * staleness policy stays honest. Content addressing means coverage is
   * the CACHE's, not the rendered tree's: prefetched-never-rendered
   * queries transfer, shared keys prime from whichever hook consumes the
   * entry first, and — like the router — the registry can still be
   * consulted past hydration end, so a component mounted long after (lazy route,
   * post-hydration navigation) still adopts the server's payload instead
   * of refetching. Entries are consumed one-shot (deleted on load): once
   * the cache owns the data, a stale registry payload must never shadow
   * it.
   *
   * Ordering matters twice over. The observer attaches only after priming
   * resolves (on hydrated mounts via `primeAndAttach`; on later mounts by
   * priming HERE, before the attach render effect below even exists —
   * its effect half runs synchronously inside an active flush, and mount
   * policy against a still-cold cache would refetch data the registry
   * already holds). Settled entries prime synchronously at setup;
   * streamed entries prime when their chunk lands, per query, so early
   * components go live while later boundaries still stream. No entry
   * (placeholder queries serialize nothing; SSR errors adopt at their
   * boundary) attaches immediately and lets mount policy decide.
   * @param entry - The hydration registry entry for this query's hash, if one exists.
   */
  const prime = (entry?: Partial<HydratedEntry> | null) => {
    if (entry != null && typeof entry === 'object' && (entry.t ?? 0) > 0) {
      const c = untrack(client)
      const opts = untrack(defaultedOptions)
      // Escape the setup/owned scope: hydrate() synchronously notifies
      // cache subscribers, which may write into other hooks' stores.
      runWithOwner(null, () =>
        hydrate(c, {
          mutations: [],
          queries: [
            {
              queryKey: opts.queryKey,
              queryHash: opts.queryHash,
              dehydratedAt: entry.t,
              ...(opts.meta && { meta: opts.meta }),
              ...((opts as { _type?: string })._type && {
                queryType: (opts as { _type?: string })._type,
              }),
              state: {
                data: entry.data,
                dataUpdatedAt: entry.t,
                dataUpdateCount: 1,
                error: null,
                errorUpdateCount: 0,
                errorUpdatedAt: 0,
                fetchFailureCount: 0,
                fetchFailureReason: null,
                fetchMeta: null,
                isInvalidated: false,
                status: 'success',
                fetchStatus: 'idle',
              },
            },
          ],
        } as Parameters<typeof hydrate>[1]),
      )
    }
  }

  if (!isServer) {
    cacheSub = activeClient.getQueryCache().subscribe(onCacheEvent)
    const registryKey =
      HYDRATION_KEY_PREFIX + untrack(defaultedOptions).queryHash
    const primeAndAttach = (entry?: Partial<HydratedEntry> | null) => {
      prime(entry)
      setPrimed(true)
      attach()
    }
    const settle = hydratedMount ? primeAndAttach : prime
    const entry = takeHydrationValue<Partial<HydratedEntry> | null>(registryKey)
    if (entry?.status === 'resolved') settle(entry.value)
    else if (entry?.status === 'rejected') settle()
    else if (entry?.status === 'pending')
      entry.promise.then(settle, () => settle())
    else if (hydratedMount) primeAndAttach()
    if (!hydratedMount) {
      createRenderEffect(
        () => isRestoring(),
        (restoring) => {
          if (!restoring) attach()
        },
      )
    }
    onCleanup(() => {
      disposed = true
      observerSub?.()
      observerSub = null
      cacheSub?.()
      cacheSub = null
    })
  }

  /**
   * The cache entry for the current options, without the `version` read —
   * for the setup-time snapshots below (`metaProjection`'s seed,
   * `mountedAt`), which run in whatever computation is instantiating this
   * component. Under hydration that matters: priming bumps `version`
   * during setup, and Solid holds a write made during the hydration pass —
   * a computation in the pass that reads the written signal, tracked or
   * not, is served the pre-write snapshot and replays at release. For the
   * hook's own derived nodes that replay is the takeover. For the
   * instantiating computation (a boundary's children, a `<Show>` branch)
   * it is a remount: the hydrated component is disposed and re-created as
   * a client render, and the server value stops holding the DOM. So the
   * snapshots read the cache, never the signal.
   * @returns The cache entry for the current options.
   */
  const lookupQuery = (): Query<
    TQueryFnData,
    TError,
    TQueryData,
    TQueryKey
  > => {
    const c = client()
    syncClient(c)
    const cache = c.getQueryCache()
    const opts = defaultedOptions()
    const existing = cache.get<TQueryFnData, TError, TQueryData, TQueryKey>(
      opts.queryHash,
    )
    if (existing) return (lastQuery = existing)
    if (lastQuery?.queryHash === opts.queryHash) return lastQuery
    return (lastQuery = cache.build(c, opts as any) as any)
  }
  const query = (): Query<TQueryFnData, TError, TQueryData, TQueryKey> => {
    version()
    return lookupQuery()
  }

  const isEnabled = () => {
    const opts = defaultedOptions()
    const enabled =
      typeof opts.enabled === 'function'
        ? (opts.enabled as (q: any) => boolean)(untrack(query))
        : opts.enabled
    return enabled !== false
  }

  const resolvePlaceholder = (
    opts: ReturnType<typeof defaultedOptions>,
  ): TQueryData | undefined => {
    const placeholder = opts.placeholderData
    if (placeholder === undefined) return undefined
    // The function form receives previous data/query in React Query as a
    // `keepPreviousData` vehicle. Solid 2 holds the previous committed value
    // natively while a new promise is pending, so previous-data plumbing is
    // unnecessary here; a function placeholder computes from nothing.
    return typeof placeholder === 'function'
      ? (placeholder as () => TQueryData | undefined)()
      : placeholder
  }

  /**
   * The data compute. It returns either the settled `{ value }` root or a
   * promise of it — the engine does the rest: pending reads suspend into
   * `<Loading>` (holding the previous committed value on refetch),
   * rejections surface to `<Errored>`, transitions hold commits until
   * in-flight answers land, and on the server the settled value serializes
   * for hydration adoption on the client.
   */
  // Stable promise identity across recomputes: mid-flight version bumps
  // (fetch dispatch, observer updates) re-run the data compute while the
  // same underlying fetch is pending. Chaining a fresh `.then` each time
  // would hand the engine a new pending promise per recompute — the node
  // keeps restarting its pending tracking and the settle can be missed
  // (observed as `isPending` probes stuck true after the fetch lands).
  let chained: {
    base: Promise<unknown>
    select: unknown
    value: Promise<{ value: TData }>
  } | null = null
  const chainOnce = (
    base: Promise<any>,
    select: unknown,
    wrap: (d: any) => { value: TData },
  ): Promise<{ value: TData }> => {
    if (chained?.base !== base || chained.select !== select) {
      chained = { base, select, value: base.then(wrap) }
    }
    return chained.value
  }

  const computeData = (
    prev?: TData,
  ): { value: TData } | Promise<{ value: TData }> => {
    const opts = defaultedOptions()
    const q = query()
    const state = q.state
    const select = opts.select
    const wrap = (d: any): { value: TData } => ({
      value: select ? select(d as TQueryData) : (d as TData),
    })

    // Placeholder: show immediately instead of suspending while the first
    // fetch runs. When the fetch lands the version bump swaps in real data.
    if (state.data === undefined && state.status === 'pending') {
      const placeholder = resolvePlaceholder(opts)
      if (placeholder !== undefined) return wrap(placeholder)
    }

    // A fetch in flight (including paused-offline with a retryer attached):
    // hand the engine the promise. First load suspends; refetch holds the
    // previous committed value and marks the node pending — which is what
    // lets a mutation's invalidations hold its settle transition until
    // fresh data lands.
    //
    // Exception: a FIRST compute that already has a value to show
    // (initialData, hydrated or shared cache data with a mount refetch in
    // flight) returns the value — suspending would have nothing committed
    // to hold, blanking the UI on mount. The refetch stays observable via
    // fetchStatus; the settle lands through the next version bump.
    //
    // The hold covers only the fetch's own answer. Data written to the cache
    // during the fetch (each chunk of a streamed query, a `setQueryData`)
    // shows when it lands, as it does in the other adapters.
    if (state.fetchStatus !== 'idle') {
      const promise = q.promise
      if (fetchStart?.query === q && !fetchStart.promise) {
        fetchStart.promise = promise
      } else if (fetchStart?.query !== q || fetchStart.promise !== promise) {
        fetchStart = { query: q, promise, data: state.data }
      }
      if (
        promise &&
        (state.data === undefined ||
          (prev !== undefined && state.data === fetchStart.data))
      ) {
        return chainOnce(promise, select, wrap)
      }
    }

    if (state.status === 'error') {
      // No stale value to serve means the read cannot produce TData — the
      // rejection surfaces through the graph to the nearest <Errored>.
      // With stale data present, throw only if throwOnError opts in, and
      // not while a fetch is still running: it may yet replace the error.
      if (
        state.data === undefined ||
        (state.fetchStatus === 'idle' &&
          shouldThrowError(opts.throwOnError as any, [
            state.error as any,
            q as any,
          ]))
      ) {
        throw state.error
      }
    }

    if (state.data !== undefined) return wrap(state.data)

    // Pending-idle: nothing in flight, nothing cached. If the query is
    // enabled, the tracked read itself starts the fetch (the router
    // `query()` model — reads pull the async). This is not just the server
    // path: on the client it is what revives a query whose enabling change
    // arrives while the subtree is parked under a suspended boundary —
    // parked boundaries hold effects, so the observer's option-driven fetch
    // can never fire there, but computes still re-run. `q.fetch` dedupes
    // against any fetch the observer already started.
    if (isEnabled()) {
      /**
       * Never start a fetch inside the hydration window. Adoption
       * trace-runs this compute even on a hit (solid mocks `fetch` there,
       * but a TanStack fetch is invisible to that mock) — a query fetching
       * here would wedge on hydration's Promise mock inside its queryFn
       * and then swallow every later legitimate refetch through retryer
       * dedupe. During hydration the value comes from adoption or node
       * priming; if a fetch is genuinely needed, the post-priming observer
       * attach issues it outside the window.
       */
      if (isHydrating()) {
        return NEVER
      }
      /**
       * Same discipline until this hook's serialized node entry has primed
       * the cache (or was found absent): the takeover recompute at
       * hydration end can land before a streamed entry does, and fetching
       * against the still-empty cache would race data the stream already
       * carries. The read is tracked — priming resolves through
       * `setPrimed`, re-running this compute, and an entry-less query
       * falls through to a normal fetch here.
       */
      if (!primed()) {
        return NEVER
      }
      /**
       * Same discipline while a persister is restoring: the restored value
       * is about to land in the cache, so pulling a fetch now would race
       * it. The read is tracked — `isRestoring` flipping false re-runs
       * this compute (and the deferred observer attach engages mount
       * policy), so the fetch fires then if the restore left a gap.
       */
      if (isRestoring()) {
        return NEVER
      }
      /**
       * Sync observer policy before pulling. Under a suspended boundary
       * the options render effect is deferred, so on an enabled flip or
       * key change this compute runs first and the effect only lands
       * after the revival fetch settles — at which point a "changed"
       * options diff against now-stale data would issue a redundant
       * policy refetch. Syncing here means any policy fetch starts now
       * (and `q.fetch` dedupes into it), and the deferred effect later
       * sees the identical options object — a no-op diff.
       */
      if (!isServer) observer.setOptions(opts)
      return chainOnce(q.fetch(opts), select, wrap)
    }
    /**
     * Disabled, with nothing cached. The three guards above are all
     * unreachable on the server, but this one is not, and parking here has
     * no server meaning: the render has to finish, and nothing will enable
     * the query or write the cache before it does. So commit the idle
     * value — 'pending' with no data IS a disabled query's settled SSR
     * truth, which is the contract `serverMeta` already honors by not
     * tying its read to this node while disabled, and it is the state the
     * client hydrates to. Committed rather than passed through `wrap`:
     * `select` must not be invoked on absent data.
     */
    if (isServer) return { value: undefined as TData }
    return NEVER
  }

  /**
   * THE data node: one projection, identical on both sides — the router
   * "feed `query()` into `createProjection`" shape. The derive asks the
   * cache for the answer (`computeData`) and the engine owns everything
   * else: the server runs the derive, waits, and serializes the settled
   * store under this node's id (`deferStream` holds the flush); pending
   * reads suspend into `<Loading>`; a hydrating client adopts the
   * serialized value and re-derives once hydration hands over; and every
   * landing — refetch, invalidation, placeholder upgrade — auto-reconciles
   * into the existing proxy graph (keyed by `reconcile`, default `'id'`),
   * so deep reads are fine-grained and item identity survives fetches.
   *
   * The root wrapper exists because store roots must be objects —
   * primitive data rides the `value` leaf as a plain signal read. The
   * draft's committed `value` doubles as the previous-data signal for the
   * first-paint exception in `computeData`.
   *
   * Default ('server') hydration semantics: the serialized value owns the
   * node while it hydrates. Outside every still-pending streamed boundary,
   * a cache write commits immediately. Under a pending boundary it waits
   * for that boundary to resume, which hydrates against the server
   * snapshot.
   */
  const dataStore = createProjection<{ value: TData }>(
    (draft) => computeData(draft.value),
    {} as { value: TData },
    {
      key: untrack(() => options().reconcile),
      deferStream: untrack(() => options().deferStream),
    },
  )
  const data = () => dataStore.value

  /**
   * Scalar result metadata.
   *
   * Client: a projection reconciled per-field from query state on every
   * cache event, so each field is its own fine-grained signal — a component
   * reading only `isFetching` re-runs on fetchStatus flips, not on every
   * state transition.
   *
   * Server: boundaries guarantee that only settled state serializes, and
   * meta must honor the same contract (solid's own `isPending` suspends
   * rather than ever serialize `true`). A projection cannot: its compute
   * runs once at setup and never re-pulls, freezing an in-flight snapshot
   * ('pending'/'fetching') into HTML that the hydrating client — reading
   * the primed, settled cache — contradicts. So on the server every meta
   * read pulls live query state, and while the entry is unsettled (pending
   * with a fetch in flight, or one it can start) the read ties itself to the data
   * node, which throws the pending read and holds the boundary until
   * settle. A disabled pending query is served as-is: 'pending' IS its
   * settled SSR truth, and the client hydrates the identical state.
   * @returns The scalar metadata read live from the query's state.
   */
  const serverMeta = (): MetaState => {
    if (query().state.status === 'pending' && isEnabled()) data()
    return metaFrom(query().state)
  }
  /**
   * Created on BOTH sides even though the server never reads it: hydration
   * id assignment is positional, so every reactive node a hook creates on
   * the client must have a server counterpart (and vice versa) or every id
   * downstream shifts and hydration key-misses the whole subtree.
   */
  const metaProjection = createProjection<MetaState>(
    (draft) => {
      Object.assign(draft, metaFrom(query().state))
    },
    untrack(() => metaFrom(lookupQuery().state)),
  )
  const meta = isServer
    ? new Proxy({} as MetaState, {
        get: (_, key) => serverMeta()[key as keyof MetaState],
      })
    : metaProjection

  /**
   * Server: read live counts instead of a setup snapshot — "mount" resolves
   * post-settle there, so `isFetchedAfterMount` serializes `false`, which is
   * exactly what the hydrating client computes (its mount snapshot equals
   * the hydrated counts).
   */
  const mountedAt = isServer
    ? {
        get dataUpdateCount() {
          return untrack(query).state.dataUpdateCount
        },
        get errorUpdateCount() {
          return untrack(query).state.errorUpdateCount
        },
      }
    : untrack(() => {
        const state = lookupQuery().state
        return {
          dataUpdateCount: state.dataUpdateCount,
          errorUpdateCount: state.errorUpdateCount,
        }
      })

  const hasPlaceholder = () =>
    meta.status === 'pending' &&
    untrack(() => resolvePlaceholder(defaultedOptions())) !== undefined
  const status = () => (hasPlaceholder() ? 'success' : meta.status)
  const isPending = () => status() === 'pending'
  /**
   * A refetch of settled data is a transition: the state write that flips
   * `fetchStatus` to 'fetching' is held in the same batch as the pending
   * data node, so the committed meta channel cannot show it mid-hold — by
   * design, held updates commit atomically. The observable channel for
   * "a new answer is in flight" during a hold is core's pending probe.
   * The committed `fetchStatus` covers the first load (where the probe
   * would see an uninitialized node) and untracked/imperative reads.
   * @returns `true` while a fetch for this query is in flight.
   */
  const isFetching = () =>
    meta.fetchStatus === 'fetching' || isValuePending(() => data())
  const isError = () => status() === 'error'
  const isStale = () => {
    const opts = defaultedOptions()
    const q = untrack(query)
    const staleTime =
      typeof opts.staleTime === 'function'
        ? (opts.staleTime as (q: any) => number | 'static')(q)
        : opts.staleTime
    version()
    return q.isStaleByTime(staleTime)
  }

  const result = {
    get data() {
      return data()
    },
    get error() {
      return meta.error as TError | null
    },
    get status() {
      return status()
    },
    get fetchStatus() {
      return meta.fetchStatus
    },
    get isPending() {
      return isPending()
    },
    get isSuccess() {
      return status() === 'success'
    },
    get isError() {
      return isError()
    },
    get isLoading() {
      return isPending() && isFetching()
    },
    get isFetching() {
      return isFetching()
    },
    get isRefetching() {
      return isFetching() && !isPending()
    },
    get isPaused() {
      return meta.fetchStatus === 'paused'
    },
    get isEnabled() {
      return isEnabled()
    },
    get isLoadingError() {
      return isError() && meta.dataUpdatedAt === 0
    },
    get isRefetchError() {
      return isError() && meta.dataUpdatedAt !== 0
    },
    get isPlaceholderData() {
      return hasPlaceholder()
    },
    get isStale() {
      return isStale()
    },
    get isFetched() {
      return meta.dataUpdateCount > 0 || meta.errorUpdateCount > 0
    },
    get isFetchedAfterMount() {
      return (
        meta.dataUpdateCount > mountedAt.dataUpdateCount ||
        meta.errorUpdateCount > mountedAt.errorUpdateCount
      )
    },
    get dataUpdatedAt() {
      return meta.dataUpdatedAt
    },
    get errorUpdatedAt() {
      return meta.errorUpdatedAt
    },
    get failureCount() {
      return meta.fetchFailureCount
    },
    get failureReason() {
      return meta.fetchFailureReason as TError | null
    },
    get errorUpdateCount() {
      return meta.errorUpdateCount
    },
    get promise() {
      return resolve(() => data())
    },
    refetch: ((refetchOptions) => {
      // A held transition defers the setOptions render effect, so after a
      // key switch the observer can still carry the previous key's options.
      // Sync to the latest computed options first: an imperative refetch
      // targets what the UI is currently asking for, not what last
      // committed.
      if (!isServer && latestOptions) {
        observer.setOptions(latestOptions)
      }
      return observer.refetch(refetchOptions)
    }) as QueryObserverResult<TData, TError>['refetch'],
  }

  return {
    result: result as unknown as UseBaseQueryResult<TData, TError>,
    observer,
    query,
    defaultedOptions,
    isFetching,
    status,
  } as unknown as BaseQueryLayer<
    TQueryFnData,
    TError,
    TData,
    TQueryData,
    TQueryKey
  >
}
