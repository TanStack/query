import { createPageLoader } from './infiniteQueryBehavior'
import { onlineManager } from './onlineManager'
import { Removable } from './removable'
import { CancelledError, contextRetryer, createRetryer } from './retryer'
import {
  ensureQueryFn,
  replaceData,
  resolveValue,
  skipToken,
  timeUntilStale,
} from './utils'
import type { PageLoaderOptions } from './infiniteQueryBehavior'
import type { QueryCache } from './queryCache'
import type { QueryClient } from './queryClient'
import type { QueryObserver } from './queryObserver'
import type { Retryer } from './retryer'
import type {
  CancelOptions,
  DefaultError,
  FetchStatus,
  InfiniteData,
  InitialDataFunction,
  QueryFunction,
  QueryFunctionContext,
  QueryKey,
  QueryMeta,
  QueryOptions,
  QueryStatus,
  SetDataOptions,
  StaleTime,
} from './types'

// TYPES

interface QueryConfig<
  TQueryFnData,
  TError,
  TData,
  TQueryKey extends QueryKey = QueryKey,
> {
  client: QueryClient
  queryKey: TQueryKey
  queryHash: string
  options?: QueryOptions<TQueryFnData, TError, TData, TQueryKey>
  defaultOptions?: QueryOptions<TQueryFnData, TError, TData, TQueryKey>
  state?: QueryState<TData, TError>
}

/**
 * The raw state stored on a `Query` instance. This is the underlying state
 * that observer results (e.g. `QueryObserverResult`) are derived from.
 */
export interface QueryState<TData = unknown, TError = DefaultError> {
  /**
   * The last successfully resolved data for the query.
   */
  data: TData | undefined
  /**
   * The number of times the query has successfully resolved.
   */
  dataUpdateCount: number
  /**
   * The timestamp for when the query most recently returned the `status` as `"success"`.
   */
  dataUpdatedAt: number
  /**
   * The error object for the query, if the last attempt resulted in an error.
   * - Defaults to `null`.
   */
  error: TError | null
  /**
   * The sum of all errors, incremented every time the query resolves with an error.
   */
  errorUpdateCount: number
  /**
   * The timestamp for when the query most recently returned the `status` as `"error"`.
   */
  errorUpdatedAt: number
  /**
   * The failure count for the current fetch.
   * - Incremented every time the fetch fails.
   * - Reset to `0` when the fetch succeeds.
   */
  fetchFailureCount: number
  /**
   * The reason the current fetch failed, as reported by the retryer.
   * - Reset to `null` when the fetch succeeds.
   */
  fetchFailureReason: TError | null
  /**
   * Metadata passed to the currently in-flight (or most recent) fetch, e.g. the
   * `fetchMore` direction for infinite queries.
   */
  fetchMeta: FetchMeta | null
  /**
   * Whether the query has been marked as invalidated via `invalidate()`.
   * - Reset to `false` whenever the query resolves successfully.
   */
  isInvalidated: boolean
  /**
   * The status of the query.
   * - `pending` if there's no cached data and no attempt was finished yet.
   * - `error` if the last attempt resulted in an error.
   * - `success` if the query has data.
   */
  status: QueryStatus
  /**
   * The fetch status of the query.
   * - `fetching`: the `queryFn` is currently executing.
   * - `paused`: a fetch wanted to run but has been paused (see network mode).
   * - `idle`: the query is not fetching.
   */
  fetchStatus: FetchStatus
}

/**
 * The direction an infinite query fetches in: `'forward'` for the next page, `'backward'` for the
 * previous one.
 */
export type FetchDirection = 'forward' | 'backward'

/**
 * Metadata for a fetch, e.g. the direction when an infinite query fetches more pages.
 */
export interface FetchMeta {
  /**
   * Set when an infinite query fetches another page, with the direction to fetch in.
   */
  fetchMore?: { direction: FetchDirection }
}

/**
 * Options for a single fetch of a query.
 */
export interface FetchOptions<TData = unknown> {
  /**
   * If `true`, an in-flight fetch is cancelled before starting a new one, when the query already
   * has data. Otherwise, the in-flight fetch is reused.
   */
  cancelRefetch?: boolean
  /**
   * Metadata of the fetch, stored in the query's `fetchMeta` state.
   */
  meta?: FetchMeta
  /**
   * A promise to use for the first attempt instead of calling `fetchFn`, e.g. a pending promise
   * restored by `hydrate`.
   */
  initialPromise?: Promise<TData>
}

interface FailedAction<TError> {
  type: 'failed'
  failureCount: number
  error: TError
}

interface FetchAction {
  type: 'fetch'
  meta?: FetchMeta
}

interface SuccessAction<TData> {
  data: TData | undefined
  type: 'success'
  updatedAt?: number
  manual?: boolean
}

interface ErrorAction<TError> {
  type: 'error'
  error: TError
}

interface InvalidateAction {
  type: 'invalidate'
}

interface PauseAction {
  type: 'pause'
}

interface ContinueAction {
  type: 'continue'
}

interface SetStateAction<TData, TError> {
  type: 'setState'
  state: Partial<QueryState<TData, TError>>
}

/**
 * The actions a query dispatches to update its state, e.g. when it starts fetching, fails, or
 * succeeds.
 */
export type Action<TData, TError> =
  | ContinueAction
  | ErrorAction<TError>
  | FailedAction<TError>
  | FetchAction
  | InvalidateAction
  | PauseAction
  | SetStateAction<TData, TError>
  | SuccessAction<TData>

// The `signal` of every query function context. Reading it creates the controller, which marks the
// signal as used. V8 stores objects with a getter of their own in a much slower way.
const signalProperty = {
  enumerable: true,
  get(this: { [contextRetryer]: Retryer }) {
    return (this[contextRetryer].abortController ??= new AbortController())
      .signal
  },
}

type QueryPatch<TData, TError> = {
  continue: { fetchStatus: 'fetching' }
  pause: { fetchStatus: 'paused' }
  invalidate: { isInvalidated: true }
  failed: { fetchFailureCount: number; fetchFailureReason: TError }
  fetch: ReturnType<typeof fetchState> & { fetchMeta: FetchMeta | null }
  setState: Partial<QueryState<TData, TError>>
  success: QueryState<TData, TError> & ReturnType<typeof successState<TData>>
  error: {
    error: TError
    errorUpdateCount: number
    errorUpdatedAt: number
    fetchFailureCount: number
    fetchFailureReason: TError
    fetchStatus: 'idle'
    status: 'error'
    isInvalidated: true
  }
}

// CLASS

/**
 * Represents a single cached query. A `Query` holds the query's key, options,
 * state (data/error/status), and the observers currently subscribed to it.
 *
 * Instances are created and managed internally by `QueryCache`; application
 * code typically interacts with queries indirectly through `QueryClient` or
 * a framework hook like `useQuery`. Direct access to a `Query` instance is
 * possible via `queryCache.find()`/`findAll()` for inspecting cache state.
 * @example
 * ```ts
 * const queryCache = queryClient.getQueryCache()
 * const query = queryCache.find({ queryKey: ['posts'] })
 *
 * if (query) {
 *   console.log(query.state.dataUpdatedAt)
 * }
 * ```
 */
export class Query<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> extends Removable<QueryMeta> {
  queryKey: TQueryKey
  queryHash: string
  options!: QueryOptions<TQueryFnData, TError, TData, TQueryKey>
  state: QueryState<TData, TError>
  /**
   * `'infinite'` for an infinite query, otherwise `undefined`. Set from the option with the same
   * name, and kept when later options have none.
   * @internal
   */
  queryType?: 'infinite'
  /**
   * Shared with the persister so its scheduled save can read the state produced by this fetch.
   * @internal
   */
  fetchSnapshot?: { state?: QueryState<TData, TError> }
  #initialState: QueryState<TData, TError>
  #revertState?: QueryState<TData, TError>
  #cache: QueryCache
  #client: QueryClient
  #retryer?: Retryer<TData>
  #fetchPromise?: Promise<TData>
  observers: Array<QueryObserver<any, any, any, any, any>>
  #defaultOptions?: QueryOptions<TQueryFnData, TError, TData, TQueryKey>

  constructor(config: QueryConfig<TQueryFnData, TError, TData, TQueryKey>) {
    super()

    this.#defaultOptions = config.defaultOptions
    this.setOptions(config.options)
    this.observers = []
    this.#client = config.client
    this.#cache = this.#client.getQueryCache()
    this.queryKey = config.queryKey
    this.queryHash = config.queryHash
    this.#initialState = getDefaultState(this.options)
    this.state = config.state ?? this.#initialState
    this.scheduleGc()
  }

  /**
   * The promise for the currently in-flight fetch, if the query is fetching.
   * `undefined` when the query is not fetching.
   * @returns The promise of the in-flight fetch, or `undefined`.
   */
  get promise(): Promise<TData> | undefined {
    return this.#retryer?.promise
  }

  /**
   * Replaces the query's options. If the query has no data yet, it gets the `initialData` from the
   * new options, if any.
   * @internal
   * @param options - The new query options, merged on top of the query's default options.
   */
  setOptions(
    options?: QueryOptions<TQueryFnData, TError, TData, TQueryKey>,
  ): void {
    this.options = { ...this.#defaultOptions, ...options }

    this.queryType ||= options?.queryType

    // oxlint-disable-next-line typescript/no-unnecessary-condition -- the constructor calls 'setOptions' before it assigns 'state'
    if (this.state && this.state.data === undefined) {
      const defaultState = getDefaultState(this.options)
      if (defaultState.data !== undefined) {
        this.setState(
          successState(defaultState.data, defaultState.dataUpdatedAt),
        )
        this.#initialState = defaultState
      }
    }
  }

  protected override optionalRemove() {
    if (!this.observers.length && this.state.fetchStatus === 'idle') {
      this.#cache.remove(this)
    }
  }

  /**
   * Writes new data to the query and marks it as successfully fetched.
   * @internal
   * @param newData - The data to write. Structural sharing with the current data is applied.
   * @param options - Set `updatedAt` to override the timestamp, and `manual` to mark the write as
   * manual (e.g. from `queryClient.setQueryData`).
   * @returns The data that was written.
   */
  setData(
    newData: TData,
    options: SetDataOptions & { manual?: boolean },
  ): TData {
    const data = replaceData(this.state.data, newData, this.options)

    const state = {
      ...this.state,
      ...successState(data, options.updatedAt),
      dataUpdateCount: this.state.dataUpdateCount + 1,
      ...(!options.manual && {
        fetchStatus: 'idle' as const,
        fetchFailureCount: 0,
        fetchFailureReason: null,
      }),
    }
    // Cancelling an in-flight fetch must preserve manual cache updates.
    if (options.manual && this.#revertState) {
      this.#revertState = state
    }
    if (!options.manual && this.fetchSnapshot) {
      this.fetchSnapshot.state = state
    }
    this.#dispatch({ ...options, data, type: 'success' }, state)

    return data
  }

  /**
   * Merges the given partial state directly into this query's state, notifying observers. Used
   * by persistence and broadcast plugins to restore a state snapshot, and by devtools to let a
   * user manually trigger a loading/error state or edit the cached data.
   * @param state - The partial state to merge into the query's state.
   */
  setState(state: Partial<QueryState<TData, TError>>): void {
    this.#dispatch({ type: 'setState', state }, state)
  }

  /**
   * Cancels the query's currently in-flight fetch, if any.
   * - Returns a promise that resolves once the cancellation has settled.
   * - If no fetch is in progress, resolves immediately.
   * @param options - Set `revert` to restore the state from before the fetch started or the last
   * manual cache update during that fetch. Set `silent` to suppress the cancellation error when
   * a new fetch replaces the cancelled one.
   * @returns A promise that resolves once the cancellation has settled.
   * @example
   * ```ts
   * await query.cancel()
   * ```
   */
  cancel(options?: CancelOptions): Promise<void> {
    const retryer = this.#retryer
    // A listener can call this again while the fetch is being cancelled
    if (this.#fetchPromise && !retryer!.cancelled) {
      retryer!.cancelled = new CancelledError(options)
      if (options?.revert) {
        this.setState({ ...this.#revertState, fetchStatus: 'idle' })
      }
      retryer!.cancel()
    }
    // The rejected fetch settles first
    return Promise.resolve()
  }

  /**
   * Silently cancels any in-flight fetch, then clears the query's garbage
   * collection timeout. Called by `QueryCache` when the query is removed from
   * the cache.
   * @see {@link Query#cancel}
   */
  override destroy(): void {
    this.cancel({ silent: true })
    // An abort listener can unsubscribe and schedule GC during cancellation.
    super.destroy()
  }

  /**
   * The state the query was created with.
   * @internal
   * @returns The state the query had when it was first created, used by {@link Query#reset}.
   */
  get resetState(): QueryState<TData, TError> {
    return this.#initialState
  }

  /**
   * Silently cancels any in-flight fetch and restores the query's initial
   * state, including any `initialData`. An idle query keeps its existing
   * garbage collection timer.
   */
  reset(): void {
    this.cancel({ silent: true })
    this.setState(this.resetState)
  }

  /**
   * Returns `true` if the query has at least one observer for which `enabled`
   * does not resolve to `false`.
   * @returns `true` if the query has an enabled observer.
   */
  isActive(): boolean {
    return this.observers.some(
      (observer) => resolveValue(observer.options.enabled, this) !== false,
    )
  }

  /**
   * Returns `true` if the query is disabled, meaning it will not fetch
   * automatically.
   * - If the query has observers, it is disabled when none of them are active
   *   (see `isActive`).
   * - If the query has no observers, it is disabled when its `queryFn` is
   *   `skipToken` or it has never been fetched.
   * @returns `true` if the query is disabled.
   */
  isDisabled(): boolean {
    if (this.observers.length) {
      return !this.isActive()
    }
    // if a query has no observers, it should still be considered disabled if it never attempted a fetch
    return this.options.queryFn === skipToken || !this.isFetched()
  }

  /**
   * Returns `true` if the query has been fetched, i.e. it has resolved with
   * either data or an error at least once.
   * @returns `true` if the query has been fetched.
   */
  isFetched() {
    return this.state.dataUpdateCount + this.state.errorUpdateCount > 0
  }

  /**
   * Returns `true` if the query has data and at least one observer configured with
   * `staleTime: 'static'`, meaning it is treated as never stale.
   * @returns `true` if the query is static.
   */
  isStatic(): boolean {
    return (
      this.state.data !== undefined &&
      this.observers.some(
        (observer) =>
          resolveValue(observer.options.staleTime, this) === 'static',
      )
    )
  }

  /**
   * Returns `true` if the query is stale.
   * - If the query has observers, defers to whether any observer's current
   *   result reports `isStale` (which accounts for each observer's own
   *   `staleTime` and `enabled` state).
   * - If the query has no observers, it is considered stale when it has no
   *   data or has been invalidated.
   * @returns `true` if the query is stale.
   * @see {@link Query#isStaleByTime}
   * @example
   * ```ts
   * if (query.isStale()) {
   *   // refetch or otherwise treat the cached data as outdated
   * }
   * ```
   */
  isStale(): boolean {
    // check observers first, their `isStale` has the source of truth
    // calculated with `isStaleByTime` and it takes `enabled` into account
    if (this.observers.length) {
      return this.observers.some(
        (observer) => observer.getCurrentResult().isStale,
      )
    }

    return this.state.data === undefined || this.state.isInvalidated
  }

  /**
   * Returns `true` if the query's data is stale relative to the given
   * `staleTime` (defaults to `0`).
   * - A query with no data is always stale.
   * - `staleTime: 'static'` is never stale.
   * - An invalidated query is always stale.
   * - Otherwise, staleness is based on elapsed time since `dataUpdatedAt`.
   * @param staleTime - The time, in milliseconds, after which data is considered stale, or
   * `'static'` to never treat existing data as stale. A query without data is stale either way.
   * @returns `true` if the query's data is stale.
   * @see {@link Query#isStale}
   * @example
   * ```ts
   * const isStale = query.isStaleByTime(60 * 1000)
   * ```
   */
  isStaleByTime(staleTime: StaleTime = 0): boolean {
    // no data is always stale
    if (this.state.data === undefined) {
      return true
    }
    // static is never stale
    if (staleTime === 'static') {
      return false
    }
    // if the query is invalidated, it is stale
    if (this.state.isInvalidated) {
      return true
    }

    return !timeUntilStale(this.state.dataUpdatedAt, staleTime)
  }

  /**
   * Refetches the query when the window regains focus, if an observer wants that, and continues a
   * paused fetch.
   * @internal
   */
  onFocus(): void {
    const observer = this.observers.find((x) => x.shouldFetchOnWindowFocus())

    observer?.refetch({ cancelRefetch: false })

    // Continue fetch if currently paused
    this.#retryer?.continue()
  }

  /**
   * Refetches the query when the app reconnects, if an observer wants that, and continues a paused
   * fetch.
   * @internal
   */
  onOnline(): void {
    const observer = this.observers.find((x) => x.shouldFetchOnReconnect())

    observer?.refetch({ cancelRefetch: false })

    // Continue fetch if currently paused
    this.#retryer?.continue()
  }

  /**
   * Subscribes an observer to the query, which is not garbage collected while it has one.
   * @internal
   * @param observer - The observer to add. Adding an observer that is already subscribed does
   * nothing.
   */
  addObserver(observer: QueryObserver<any, any, any, any, any>): void {
    if (!this.observers.includes(observer)) {
      this.observers.push(observer)
      this.scheduleGc()

      this.#cache.notify({ type: 'observerAdded', query: this, observer })
    }
  }

  /**
   * Unsubscribes an observer from the query.
   * @internal
   * @param observer - The observer to remove. When the last observer is removed, the in-flight
   * fetch and its retries continue unless the query read its abort signal or the initial fetch
   * is paused before its first attempt. Garbage collection is scheduled for cached queries.
   */
  removeObserver(observer: QueryObserver<any, any, any, any, any>): void {
    const index = this.observers.indexOf(observer)
    if (index !== -1) {
      this.observers.splice(index, 1)

      // An initial fetch paused before its first attempt hasn't had a chance to read the signal.
      if (
        !this.observers.length &&
        this.#fetchPromise &&
        (this.#retryer!.abortController ||
          (this.state.fetchStatus === 'paused' &&
            this.state.status === 'pending' &&
            this.state.fetchFailureCount === 0))
      ) {
        this.cancel({ revert: true })
      }

      this.scheduleGc()

      this.#cache.notify({ type: 'observerRemoved', query: this, observer })
    }
  }

  /**
   * Returns the number of observers currently subscribed to this query.
   * @returns The number of observers.
   * @example
   * ```ts
   * if (query.getObserversCount() === 0) {
   *   // no component is currently watching this query
   * }
   * ```
   */
  getObserversCount(): number {
    return this.observers.length
  }

  /**
   * Marks the query as invalidated, unless it is already invalidated. This
   * updates `state.isInvalidated` and notifies observers, but does not by
   * itself trigger a refetch.
   * @example
   * ```ts
   * query.invalidate()
   * ```
   */
  invalidate(): void {
    if (!this.state.isInvalidated) {
      this.#dispatch({ type: 'invalidate' }, { isInvalidated: true })
    }
  }

  /**
   * Fetches the query, i.e. runs its `queryFn` (through any configured
   * retryer/behavior) and updates the query's state with the result.
   * - If a fetch is already in flight, returns its promise instead of
   *   starting a new one, unless `fetchOptions.cancelRefetch` is set and the
   *   query already has data, in which case the current fetch is silently
   *   cancelled first.
   * - If `options` is passed, it replaces the query's current options
   *   before fetching.
   * @param options - Query options that replace the query's current options before fetching. They
   * are not applied when an in-flight fetch is reused.
   * @param fetchOptions - Set `cancelRefetch` to cancel an in-flight fetch first (only if the query
   * already has data), and `meta` to pass extra information to the query's behavior.
   * @returns A promise that resolves with the fetched data, or rejects with the fetch error. If the
   * fetch is cancelled with `revert` while the query has data, it resolves with the restored data
   * instead.
   */
  async fetch(
    options?: QueryOptions<TQueryFnData, TError, TData, TQueryKey>,
    fetchOptions?: FetchOptions<TQueryFnData>,
  ): Promise<TData> {
    // A cancelled fetch is always started again
    if (this.#fetchPromise && !this.#retryer!.cancelled) {
      if (this.state.data !== undefined && fetchOptions?.cancelRefetch) {
        // Silently cancel current fetch if the user wants to cancel refetch
        this.cancel({ silent: true })
      } else {
        // Return current promise if we are already fetching
        return this.#fetchPromise
      }
    }

    // Update config if passed, otherwise the config from the last execution is used
    if (options) {
      this.setOptions(options)
    }

    // Use the options from the first observer with a query function if no function is found.
    // This can happen when the query is hydrated or created with setQueryData.
    if (!this.options.queryFn) {
      const observer = this.observers.find((x) => x.options.queryFn)
      if (observer) {
        this.setOptions(observer.options)
      }
    }

    // Observer notifications can change the options
    const queryOptions = this.options
    // Lives as long as the fetch, so that a retry does not load the finished pages again
    let pageLoader: ReturnType<typeof createPageLoader> | undefined

    let updatedAt: number | undefined
    const setDataUpdatedAt = (value: number) => {
      updatedAt = value
    }

    // Store state in case the current fetch needs to be reverted
    this.#revertState = this.state

    // Set to fetching state if not already in it
    if (
      this.state.fetchStatus === 'idle' ||
      this.state.fetchMeta !== fetchOptions?.meta
    ) {
      this.#dispatch(
        { type: 'fetch', meta: fetchOptions?.meta },
        {
          ...fetchState(this.state.data, this.options),
          fetchMeta: fetchOptions?.meta ?? null,
        },
      )
    }

    this.fetchSnapshot = {}

    // Only the first attempt can use it
    let initialPromise = fetchOptions?.initialPromise

    // Try to fetch the data
    const retryer: Retryer<TData> = (this.#retryer = createRetryer<
      TData,
      TError
    >(
      queryOptions,
      () => {
        if (initialPromise) {
          const promise = initialPromise
          initialPromise = undefined
          return promise as Promise<any>
        }

        // A retry uses the options that an observer may have set since the last attempt. Pages keep
        // the options of the fetch, because that observer may not be infinite.
        const attemptOptions =
          queryOptions.queryType || !this.options.queryFn
            ? queryOptions
            : this.options

        const queryFn = ensureQueryFn(
          attemptOptions,
          fetchOptions as FetchOptions<any>,
        ) as QueryFunction<any, any>
        // Every call of a query function gets its own context, because it may keep or change it.
        // The retryer is enumerable here, because a persister or a wrapper may pass on a copy.
        const context = Object.defineProperty(
          {
            client: this.#client,
            queryKey: this.queryKey,
            meta: attemptOptions.meta,
            [contextRetryer]: retryer,
          },
          'signal',
          signalProperty,
        ) as unknown as QueryFunctionContext<any>
        const fetchFn = this.queryType
          ? () =>
              (pageLoader ??= createPageLoader(
                attemptOptions as PageLoaderOptions,
                this.state.data as InfiniteData<unknown> | undefined,
                fetchOptions?.meta?.fetchMore?.direction,
              ))((pageParam) => {
                if (retryer.cancelled) {
                  throw context.signal.reason
                }
                // Two calls, because `Object.defineProperties` is much slower
                return queryFn(
                  Object.defineProperty(
                    Object.defineProperty(
                      {
                        client: this.#client,
                        queryKey: this.queryKey,
                        meta: attemptOptions.meta,
                        pageParam,
                      },
                      contextRetryer,
                      { value: retryer },
                    ),
                    'signal',
                    signalProperty,
                  ) as QueryFunctionContext<any>,
                )
              })
          : queryFn

        return attemptOptions.persister
          ? attemptOptions.persister(
              fetchFn,
              context,
              this as unknown as Query,
              setDataUpdatedAt,
            )
          : fetchFn(context)
      },
      (failureCount, error) => {
        this.#dispatch(
          { type: 'failed', failureCount, error },
          {
            fetchFailureCount: failureCount,
            fetchFailureReason: error,
          },
        )
      },
      (isPaused) => {
        if (isPaused) {
          this.#dispatch({ type: 'pause' }, { fetchStatus: 'paused' })
        } else {
          this.#dispatch({ type: 'continue' }, { fetchStatus: 'fetching' })
        }
      },
      () => true,
    ))

    const fetchPromise = (async () => {
      try {
        let data
        try {
          data = await retryer.promise
        } finally {
          // Before anything is notified, so that a listener can't cancel the settled fetch
          if (this.#retryer === retryer) {
            this.#fetchPromise = this.#revertState = undefined
          }
        }
        // this is more of a runtime guard
        if (data === undefined) {
          if (process.env.NODE_ENV !== 'production') {
            console.error(
              `Query data cannot be undefined. Please make sure to return a value other than undefined from your query function. Affected query key: ${this.queryHash}`,
            )
          }
          throw new Error(`${this.queryHash} data is undefined`)
        }

        this.setData(data, { updatedAt })

        // Notify cache callback
        this.#cache.config.onSuccess?.(data, this as Query<any, any, any, any>)
        this.#cache.config.onSettled?.(
          data,
          this.state.error as any,
          this as Query<any, any, any, any>,
        )
        return data
      } catch (error: any) {
        // Not the error itself: the query function can throw before the cancellation in the same
        // tick, or reject with the `CancelledError` of another query
        const cancelled = retryer.cancelled
        if (cancelled?.silent || cancelled?.revert) {
          // A silently cancelled fetch follows the one that replaced it, and a reverted one
          // resolves with the restored data. Without either, it rejects.
          const result = cancelled.silent ? this.#fetchPromise : this.state.data
          if (result === undefined) {
            throw cancelled
          }
          return result
        }
        this.#dispatch(
          { type: 'error', error },
          {
            error,
            errorUpdateCount: this.state.errorUpdateCount + 1,
            errorUpdatedAt: Date.now(),
            fetchFailureCount: this.state.fetchFailureCount + 1,
            fetchFailureReason: error,
            fetchStatus: 'idle',
            status: 'error',
            // flag existing data as invalidated if we get a background error
            // note that "no data" always means stale so we can set unconditionally here
            isInvalidated: true,
          },
        )

        // Notify cache callback
        this.#cache.config.onError?.(error, this as Query<any, any, any, any>)
        this.#cache.config.onSettled?.(
          this.state.data,
          error,
          this as Query<any, any, any, any>,
        )

        throw error // rethrow the error for further handling
      } finally {
        // The settled retryer's promise would otherwise pin this fetch's raw
        // result (a second copy after structural sharing) for the query's lifetime
        if (this.#retryer === retryer) {
          this.#retryer = undefined
          this.fetchSnapshot = undefined
        }
        this.scheduleGc()
      }
    })()
    this.#fetchPromise = fetchPromise
    retryer.start()
    return fetchPromise
  }

  #dispatch<TAction extends Action<TData, TError>>(
    action: TAction,
    patch: QueryPatch<TData, TError>[TAction['type']],
  ): void {
    this.state = { ...this.state, ...patch }

    // Keep the current iteration stable if an observer unsubscribes
    // synchronously while it is being notified.
    this.observers.slice().forEach((observer) => {
      observer.onQueryUpdate()
    })

    this.#cache.notify({ query: this, type: 'updated', action })
  }
}

/**
 * Returns the state changes applied when a query starts fetching.
 * @param data - The query's current data. If it is `undefined`, the query is also reset to
 * `'pending'` with no error.
 * @param options - The query options, whose `networkMode` decides whether the query is `'fetching'`
 * or `'paused'`.
 * @returns The partial query state for a starting fetch.
 */
export function fetchState<
  TQueryFnData,
  TError,
  TData,
  TQueryKey extends QueryKey,
>(
  data: TData | undefined,
  options: QueryOptions<TQueryFnData, TError, TData, TQueryKey>,
) {
  return {
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchStatus:
      options.networkMode === 'always' ||
      options.networkMode === 'offlineFirst' ||
      onlineManager.isOnline()
        ? 'fetching'
        : 'paused',
    ...(data === undefined &&
      ({
        error: null,
        status: 'pending',
      } as const)),
  } as const
}

/**
 * Returns the state changes applied when a query receives data.
 * @param data - The new data.
 * @param dataUpdatedAt - The timestamp the data is recorded with. Defaults to the current time.
 * @returns The partial query state for a successful update.
 */
function successState<TData>(data: TData | undefined, dataUpdatedAt?: number) {
  return {
    data,
    dataUpdatedAt: dataUpdatedAt ?? Date.now(),
    error: null,
    isInvalidated: false,
    status: 'success',
  } as const
}

/**
 * Returns the initial state of a query, based on its `initialData` and `initialDataUpdatedAt`
 * options.
 * @param options - The query options.
 * @returns The initial query state: `'success'` if `initialData` is set, otherwise `'pending'`.
 */
function getDefaultState<
  TQueryFnData,
  TError,
  TData,
  TQueryKey extends QueryKey,
>(
  options: QueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): QueryState<TData, TError> {
  const data =
    typeof options.initialData === 'function'
      ? (options.initialData as InitialDataFunction<TData>)()
      : options.initialData

  return {
    data,
    dataUpdateCount: 0,
    dataUpdatedAt: 0,
    error: null,
    errorUpdateCount: 0,
    errorUpdatedAt: 0,
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchMeta: null,
    isInvalidated: false,
    status: 'pending',
    fetchStatus: 'idle',
    ...(data !== undefined &&
      successState(
        data,
        typeof options.initialDataUpdatedAt === 'function'
          ? options.initialDataUpdatedAt()
          : options.initialDataUpdatedAt,
      )),
  }
}
