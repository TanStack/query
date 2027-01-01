import { focusManager } from './focusManager'
import { fetchState } from './query'
import { Subscribable } from './subscribable'
import { getTimers } from './timeoutManager'
import { noop, replaceData, resolveValue, shallowEqualObjects } from './utils'
import type { FetchOptions, Query, QueryState } from './query'
import type { QueryClient } from './queryClient'
import type { ManagedTimerId } from './timeoutManager'
import type {
  DefaultError,
  DefaultedQueryObserverOptions,
  QueryKey,
  QueryObserverBaseResult,
  QueryObserverOptions,
  QueryObserverOptionsBase,
  QueryObserverResult,
  RefetchOptions,
} from './types'
import type { Identity } from './utils'

type QueryObserverListener<TData, TError> = (
  result: QueryObserverResult<TData, TError>,
) => void

interface ObserverFetchOptions extends FetchOptions {
  throwOnError?: boolean
}

/** A cached view of an observer for one set of render options. */
export interface QueryObserverResultReader<TResult> {
  /** Read the result, retaining its reference while all fields are unchanged. */
  getSnapshot: () => TResult
  /** Apply this reader's options and reusable computation state after commit. */
  commit: () => void
}

/** The outcome of the `select` or `placeholderData` option. */
type Projection<TData, TError> = {
  /** The option and the arguments it was called with. */
  deps: Array<unknown>
  data: TData | undefined
} & (
  | { status?: undefined }
  | { status: 'error'; error: TError; errorUpdatedAt: number }
)

/**
 * The latest result for one set of options, and what the next one can reuse from it. Every reader has
 * its own view, which becomes the view of the observer on commit.
 * @internal
 */
export interface QueryObserverView<TData, TError, TQueryData> {
  /** The latest result, which stays the same object while its fields are equal. */
  result?: QueryObserverResult<TData, TError>
  /** The outcome of the `placeholderData` option. */
  placeholder?: Projection<TQueryData, TError>
  /** The outcome of the `select` option. */
  selection?: Projection<TData, TError>
}

/**
 * Options supplied to an observer by a caller or already resolved by the client.
 * @internal
 */
export type ObserverOptionsInput<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> =
  | QueryObserverOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey>
  | DefaultedQueryObserverOptions<
      TQueryFnData,
      TError,
      TData,
      TQueryData,
      TQueryKey
    >

/**
 * A `QueryObserver` watches a single query in the `QueryCache` and computes a
 * `QueryObserverResult` from its state, recomputing and notifying subscribers
 * whenever the underlying query (or the observer's options) changes. It is
 * the primitive that framework adapters (e.g. `useQuery`) build their hooks
 * on top of, but it can also be used directly to observe and switch between
 * queries outside of any framework.
 * @example
 * ```ts
 * const observer = new QueryObserver(queryClient, {
 *   queryKey: ['posts'],
 *   queryFn: fetchPosts,
 * })
 *
 * const unsubscribe = observer.subscribe((result) => {
 *   console.log(result.data)
 * })
 * ```
 */
export class QueryObserver<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> extends Subscribable<QueryObserverListener<TData, TError>> {
  /** @internal */
  client: QueryClient
  options!: ObserverOptionsInput<
    TQueryFnData,
    TError,
    TData,
    TQueryData,
    TQueryKey
  >
  #currentQuery!: Query<TQueryFnData, TError, TQueryData, TQueryKey>
  // The counters of the current query when the observer switched to it. Its whole state would keep the old
  // data in memory.
  #initialDataUpdateCount!: number
  #initialErrorUpdateCount!: number
  #currentResult!: QueryObserverResult<TData, TError>
  #view: QueryObserverView<TData, TError, TQueryData> = {}
  // This property keeps track of the last query with defined data.
  // It will be used to pass the previous data and query to the placeholder function between renders.
  #lastQueryWithDefinedData?: Query<TQueryFnData, TError, TQueryData, TQueryKey>
  // When the running timer fires, which can be before the result is stale. Not a usable time without a
  // timer.
  #staleAt?: number
  #staleTimeoutId?: ManagedTimerId
  // The value of the running interval. `NaN`, which equals no other value, restarts it.
  #refetchInterval?: number
  #refetchIntervalId?: ManagedTimerId
  #trackedProps?: Array<keyof QueryObserverResult>

  constructor(
    client: QueryClient,
    options: ObserverOptionsInput<
      TQueryFnData,
      TError,
      TData,
      TQueryData,
      TQueryKey
    >,
  ) {
    super()

    this.client = client

    this.setOptions(options)
  }

  protected override onSubscribe(): void {
    this.#currentQuery.addObserver(this)

    if (shouldFetch(this.#currentQuery, this.options)) {
      this.#executeFetch()
    } else {
      this.updateResult()
    }

    this.#updateTimers()
  }

  /**
   * Returns whether the observed query is currently stale and configured
   * (via the `refetchOnReconnect` option) to refetch when the network
   * reconnects.
   * @returns `true` if the observer should refetch the query on reconnect.
   */
  shouldFetchOnReconnect(): boolean {
    return shouldFetchOn(
      this.#currentQuery,
      this.options,
      this.options.refetchOnReconnect ?? this.options.networkMode !== 'always',
    )
  }

  /**
   * Returns whether the observed query is currently stale and configured
   * (via the `refetchOnWindowFocus` option) to refetch when the window
   * regains focus.
   * @returns `true` if the observer should refetch the query on window focus.
   */
  shouldFetchOnWindowFocus(): boolean {
    return shouldFetchOn(
      this.#currentQuery,
      this.options,
      this.options.refetchOnWindowFocus,
    )
  }

  /**
   * Stops observing the current query: clears all listeners, cancels the
   * stale and refetch-interval timers, and removes this observer from the
   * query it was observing. Also runs when the last listener unsubscribes.
   */
  override destroy(): void {
    this.listeners = new Set()
    this.#updateTimers()
    this.#currentQuery.removeObserver(this)
  }

  /**
   * Updates the observer's options. This will re-resolve the query being
   * observed (switching to a different query if the `queryKey` changed),
   * trigger a fetch if the new options require one and the observer has
   * subscribers, recompute the current result, and reschedule the stale and
   * refetch-interval timers as needed.
   * @param options - The new observer options. They are defaulted with {@link
   * QueryClient#defaultQueryOptions} before being applied.
   * @param query - Only for result readers: the query to observe, which can be removed already.
   * @throws {Error} In development, if `enabled` is defined and is neither a boolean nor a function.
   * @example
   * ```ts
   * observer.setOptions({ queryKey: ['posts', 1], queryFn: () => fetchPost(1) })
   * // later: switch to a different query, reusing the same observer
   * observer.setOptions({ queryKey: ['posts', 2], queryFn: () => fetchPost(2) })
   * ```
   */
  setOptions(
    options: ObserverOptionsInput<
      TQueryFnData,
      TError,
      TData,
      TQueryData,
      TQueryKey
    >,
    query?: Query<TQueryFnData, TError, TQueryData, TQueryKey>,
  ): void {
    // Both are undefined while the constructor applies the first options.
    const prevOptions = this.options as typeof this.options | undefined
    const prevQuery = this.#currentQuery as
      | Query<TQueryFnData, TError, TQueryData, TQueryKey>
      | undefined

    this.options = this.client.defaultQueryOptions(options)

    if (process.env.NODE_ENV !== 'production') {
      const { enabled } = this.options
      if (
        enabled !== undefined &&
        typeof enabled !== 'boolean' &&
        typeof enabled !== 'function'
      ) {
        throw new Error(
          'Expected enabled to be a boolean or a callback that returns a boolean',
        )
      }
    }

    this.#updateQuery(query)
    this.#currentQuery.setOptions(this.options)

    if (
      prevOptions &&
      this.client.getQueryCache().hasListeners() &&
      !shallowEqualObjects(this.options, prevOptions)
    ) {
      this.client.getQueryCache().notify({
        type: 'observerOptionsUpdated',
        query: this.#currentQuery,
        observer: this,
      })
    }

    // Fetch if there are subscribers
    if (
      this.hasListeners() &&
      shouldFetch(this.#currentQuery, this.options, prevQuery, prevOptions)
    ) {
      this.#executeFetch()
    }

    this.updateResult()
    this.#updateTimers()
  }

  /**
   * Creates a result reader that captures the supplied query options.
   * Reads cache the complete result locally and retain its reference while its
   * fields are unchanged. They do not update this observer's committed result,
   * options, or selection state. Missing queries are built in the query cache,
   * unless the reader has read the query before and the observer is subscribed.
   * Call `commit` after the render commits to apply the options and reuse the
   * reader's computation. An abandoned reader needs no cleanup.
   * @param options - The defaulted options used to read and commit the query result.
   * @returns A reader with local snapshot and computation caches.
   */
  createResultReader(
    options: DefaultedQueryObserverOptions<
      TQueryFnData,
      TError,
      TData,
      TQueryData,
      TQueryKey
    >,
  ): QueryObserverResultReader<QueryObserverResult<TData, TError>> {
    const view = { ...this.#view }
    let query: Query<TQueryFnData, TError, TQueryData, TQueryKey> | undefined

    // A subscribed observer keeps a query that was removed after this reader read it. Otherwise an update
    // or a late commit would bring it back. Without a subscription it is created again, e.g. because a
    // hidden component is shown.
    const getQuery = () =>
      (query =
        this.client.getQueryCache().get(options.queryHash) ??
        ((this.hasListeners() && query) ||
          this.client.getQueryCache().build(this.client, options)))

    return {
      getSnapshot: () =>
        // A subscribed observer keeps the result of its own view current.
        view === this.#view && this.hasListeners()
          ? this.#currentResult
          : this.#read(getQuery(), options, view),
      commit: () => {
        this.#view = view
        this.setOptions(options, getQuery())
      },
    }
  }

  #read(
    query: Query<TQueryFnData, TError, TQueryData, TQueryKey>,
    options: QueryObserverOptionsBase<
      TQueryFnData,
      TError,
      TData,
      TQueryData,
      TQueryKey
    >,
    view: QueryObserverView<TData, TError, TQueryData>,
  ): QueryObserverResult<TData, TError> {
    return (view.result = keepResult(
      view.result,
      this.createResult(query, options, view),
    ))
  }

  /**
   * Returns the most recently computed `QueryObserverResult` for the
   * observed query. This is a point-in-time read; to be notified of updates
   * as they happen, subscribe to the observer instead (its inherited
   * `subscribe` method).
   * @returns The observer's latest result.
   * @example
   * ```ts
   * const result = observer.getCurrentResult()
   * console.log(result.status, result.data)
   * ```
   */
  getCurrentResult(): QueryObserverResult<TData, TError> {
    return this.#currentResult
  }

  /**
   * Wraps a `QueryObserverResult` in a `Proxy` that records which properties are read, via
   * {@link QueryObserver#trackProp} (and an optional `onPropTracked` callback). Used by framework
   * adapters to implement the default "only re-render on properties you actually read" behavior.
   * With `notifyOnChangeProps`, there is nothing to record, so the result is returned unchanged.
   * @param result - The result to wrap.
   * @param onPropTracked - Called with the name of each property that is read.
   * @returns A proxy of `result` that tracks property reads, or `result` with `notifyOnChangeProps`.
   */
  trackResult(
    result: QueryObserverResult<TData, TError>,
    onPropTracked?: (key: keyof QueryObserverResult) => void,
  ): QueryObserverResult<TData, TError> {
    return this.options.notifyOnChangeProps
      ? result
      : new Proxy(result, {
          get: (target, key) => {
            this.trackProp(key as keyof QueryObserverResult)
            onPropTracked?.(key as keyof QueryObserverResult)
            return target[key as keyof QueryObserverResult]
          },
        })
  }

  /**
   * Records that the given `QueryObserverResult` property was read, so a subsequent update only
   * notifies this observer if a tracked property actually changed. Normally called indirectly via
   * {@link QueryObserver#trackResult}'s proxy; exposed directly for adapters that track property
   * access themselves (e.g. through their own reactivity system) instead of via the proxy.
   * @param key - The name of the property that was read.
   */
  trackProp(key: keyof QueryObserverResult) {
    if (!this.#trackedProps?.includes(key)) {
      // An error always notifies, because it may have to reach an error boundary.
      ;(this.#trackedProps ??= []).push(key, 'error')
    }
  }

  /**
   * Returns the `Query` instance this observer is currently observing.
   * @returns The observed query.
   */
  getCurrentQuery(): Query<TQueryFnData, TError, TQueryData, TQueryKey> {
    return this.#currentQuery
  }

  /**
   * Refetches the observed query and returns a promise that resolves with
   * the resulting `QueryObserverResult`.
   * @param options - Set `cancelRefetch` to `false` to keep a running fetch instead of cancelling
   * it, and `throwOnError` to `true` to reject when the refetch fails.
   * @returns A promise that resolves with the result after the refetch.
   * @example
   * ```ts
   * const result = await observer.refetch({ cancelRefetch: false })
   * console.log(result.data)
   * ```
   */
  refetch = (Object as Identity)(
    (
      options: RefetchOptions = {},
    ): Promise<QueryObserverResult<TData, TError>> =>
      this.#executeFetch(options).then(() => {
        this.updateResult()
        return this.#currentResult
      }),
  )

  #executeFetch(
    fetchOptions?: Omit<ObserverFetchOptions, 'initialPromise'>,
  ): Promise<TQueryData | undefined> {
    // Make sure we reference the latest query as the current one might have been removed
    this.#updateQuery()

    return this.#currentQuery
      .fetch(this.options, fetchOptions)
      .catch(fetchOptions?.throwOnError ? undefined : noop)
  }

  // Makes the stale timer and the refetch interval match the current result and options. They only
  // run while the observer is enabled and has listeners. A timer that is still right keeps running.
  #updateTimers(): void {
    const query = this.#currentQuery
    const active =
      this.hasListeners() && resolveValue(this.options.enabled, query) !== false

    // Without a timer these two are `false`, infinite or not numeric, which all fail the checks below
    const staleAt = (active &&
      !this.#currentResult.isStale &&
      this.#currentResult.dataUpdatedAt +
        (resolveValue(this.options.staleTime, query) as number)) as number
    const interval = (active &&
      resolveValue(this.options.refetchInterval, query)) as number

    // New data becomes stale later than the old data. A timer that still runs then stays, and starts
    // again when it fires: a new one for every update would cost more than the update itself.
    if (
      staleAt !== this.#staleAt &&
      !(this.#staleAt && staleAt > this.#staleAt && this.#staleAt > Date.now())
    ) {
      this.#staleAt = staleAt
      if (this.#staleTimeoutId !== undefined) {
        getTimers()?.clearTimeout(this.#staleTimeoutId)
        this.#staleTimeoutId = undefined
      }

      if (staleAt > 0 && staleAt < Infinity) {
        this.#staleTimeoutId = getTimers()?.setTimeout(
          () => {
            this.updateResult()
            if (!this.#currentResult.isStale) {
              this.#updateTimers()
            }
          },
          // The timeout is sometimes triggered 1 ms before the stale time expiration.
          // To mitigate this issue we always add 1 ms to the timeout.
          Math.max(staleAt - Date.now(), 0) + 1,
        )
      }
    }

    if (interval !== this.#refetchInterval) {
      this.#refetchInterval = interval
      if (this.#refetchIntervalId !== undefined) {
        getTimers()?.clearInterval(this.#refetchIntervalId)
        this.#refetchIntervalId = undefined
      }

      if (interval > 0 && interval < Infinity) {
        this.#refetchIntervalId = getTimers()?.setInterval(() => {
          if (
            this.options.refetchIntervalInBackground ||
            focusManager.isFocused()
          ) {
            this.#executeFetch()
          }
        }, interval)
      }
    }
  }

  /**
   * Computes the result for a query and options from the query's state, applying `select`,
   * `placeholderData`, and the derived flags. Subclasses override it to add their own fields.
   * @param query - The query to compute the result for.
   * @param options - The observer options to compute the result with.
   * @param view - The view that gets the result, with the selection and placeholder to reuse.
   * @returns The computed result.
   */
  protected createResult(
    query: Query<TQueryFnData, TError, TQueryData, TQueryKey>,
    options: QueryObserverOptionsBase<
      TQueryFnData,
      TError,
      TData,
      TQueryData,
      TQueryKey
    > &
      Pick<DefaultedQueryObserverOptions, '_subscribed'>,
    view: QueryObserverView<TData, TError, TQueryData>,
  ): QueryObserverResult<TData, TError> {
    const prevQuery = this.#currentQuery
    const fetchOptimistically =
      options._subscribed &&
      query.state.fetchStatus === 'idle' &&
      shouldFetch(
        query,
        options,
        this.hasListeners() && prevQuery,
        this.options,
      )
    const state = fetchOptimistically
      ? fetchState(query.state, query.options)
      : query.state
    let { data, status, error, errorUpdatedAt }: QueryState<any, TError> = state
    const isInitial = status === 'pending'

    // Runs an option, unless `outcome` already holds what it returned or threw for the same arguments,
    // and applies the outcome to the values above.
    const applyOption = <TValue>(
      outcome: Projection<TValue, TError> | undefined,
      option: any,
      ...args: Array<any>
    ): Projection<TValue, TError> | undefined => {
      const deps = [option, options.structuralSharing, args[0], args[1]]
      if (!deps.every((dep, index) => dep === outcome?.deps[index])) {
        try {
          outcome = {
            deps,
            data: replaceData(
              outcome?.data,
              resolveValue(option, ...args),
              options,
            ),
          }
        } catch (thrown) {
          outcome = {
            deps,
            // A failed selection keeps the last selected data, unless the query lost its data.
            data: isInitial ? undefined : outcome?.data,
            status: 'error',
            error: thrown as TError,
            errorUpdatedAt: Date.now(),
          }
        }
      }
      data = outcome!.data
      if (outcome!.status) {
        ;({ status, error, errorUpdatedAt } = outcome!)
      } else if (isInitial && data !== undefined) {
        status = 'success'
      }
      // A placeholder function may find something later, e.g. in the cache.
      return status === 'pending' ? undefined : outcome
    }
    view.placeholder =
      isInitial && options.placeholderData !== undefined
        ? applyOption<any>(
            view.placeholder,
            options.placeholderData,
            this.#lastQueryWithDefinedData?.state.data,
            this.#lastQueryWithDefinedData,
          )
        : undefined
    view.selection =
      options.select && data !== undefined
        ? applyOption(view.selection, options.select, data)
        : undefined

    return {
      // The fields that change most often come first, `#read` stops at the first change.
      data,
      dataUpdatedAt: state.dataUpdatedAt,
      fetchStatus: state.fetchStatus,
      status,
      isPaused: state.fetchStatus === 'paused',
      isPending: status === 'pending',
      isSuccess: status === 'success',
      isError: status === 'error',
      isLoading: status === 'pending' && state.fetchStatus === 'fetching',
      isRefetchError: status === 'error' && data !== undefined,
      error,
      errorUpdatedAt,
      failureCount: state.fetchFailureCount,
      failureReason: state.fetchFailureReason,
      errorUpdateCount: state.errorUpdateCount,
      isFetched: query.isFetched(),
      isFetchedAfterMount:
        prevQuery === query &&
        (state.dataUpdateCount > this.#initialDataUpdateCount ||
          state.errorUpdateCount > this.#initialErrorUpdateCount),
      isFetching: state.fetchStatus === 'fetching',
      isRefetching: status !== 'pending' && state.fetchStatus === 'fetching',
      isLoadingError: status === 'error' && data === undefined,
      isPlaceholderData: isInitial && status === 'success',
      isEnabled: resolveValue(options.enabled, query) !== false,
      isStale: isStale(query, options),
      refetch: this.refetch,
    } satisfies QueryObserverBaseResult<TData, TError> as QueryObserverResult<
      TData,
      TError
    >
  }

  /**
   * Recomputes and stores the current result from the current query/options, notifying listeners
   * if it changed. Framework adapters call this right after subscribing to make sure no query
   * update was missed in the gap between creating the observer and subscribing to it.
   */
  updateResult(): void {
    const prevResult = this.#currentResult as
      | QueryObserverResult<TData, TError>
      | undefined
    const nextResult = (this.#currentResult = this.#read(
      this.#currentQuery,
      this.options,
      this.#view,
    ))

    if (this.#currentQuery.state.data !== undefined) {
      this.#lastQueryWithDefinedData = this.#currentQuery
    }

    // Only notify if something has changed. The result of a committed reader can be equal without being
    // the same object. Nobody can wait for the first result, and React creates an observer for every try
    // to render: an event for each of them could start the next try.
    if (
      !prevResult ||
      nextResult === prevResult ||
      keepResult(prevResult, nextResult) === prevResult
    ) {
      return
    }

    // First, trigger the listeners
    if (
      this.options.notifyOnChangeProps !== 'none' &&
      (this.options.notifyOnChangeProps ||
        // Without tracked properties every change counts
        !this.#trackedProps?.every(
          (key) => nextResult[key] === prevResult[key],
        ))
    ) {
      for (const listener of this.listeners) {
        listener(this.#currentResult)
      }
    }

    // Then the cache listeners
    this.client.getQueryCache().notify({
      type: 'observerResultsUpdated',
      query: this.#currentQuery,
    })
  }

  #updateQuery(
    query = this.client.getQueryCache().build(this.client, this.options),
  ): void {
    const prevQuery = this.#currentQuery

    if (query !== prevQuery) {
      this.#currentQuery = query
      this.#initialDataUpdateCount = query.state.dataUpdateCount
      this.#initialErrorUpdateCount = query.state.errorUpdateCount
      this.#refetchInterval &&= NaN

      if (this.hasListeners()) {
        prevQuery.removeObserver(this)
        query.addObserver(this)
      }
    }
  }

  /**
   * Updates the observer's result when the observed query changes, and reschedules its timers.
   * @internal
   */
  onUpdate(): void {
    this.updateResult()
    this.#refetchInterval &&= NaN
    this.#updateTimers()
  }
}

/**
 * Keeps the reference of a result that has not changed.
 * @param prevResult - The previous result, or `undefined`.
 * @param result - The new result. All results of an observer have the same keys.
 * @returns `prevResult` if all fields are strictly equal, otherwise `result`.
 */
function keepResult<TResult extends object>(
  prevResult: TResult | undefined,
  result: TResult,
): TResult {
  for (const key in result) {
    if (result[key] !== prevResult?.[key]) {
      return result
    }
  }
  return prevResult!
}

/**
 * Fetches a query defined by the given options without affecting the observer's own tracked query
 * or result, and returns a promise that resolves with the `QueryObserverResult` for that fetch.
 * The promise also resolves when the query receives data from the cache while the fetch is
 * pending.
 * @param client - The `QueryClient` that owns the query.
 * @param observer - The observer that computes the result.
 * @param options - The observer options of the query to fetch.
 * @returns A promise that resolves with the result for the fetched query.
 */
export function fetchOptimistic<
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey extends QueryKey,
>(
  client: QueryClient,
  observer: QueryObserver<TQueryFnData, TError, TData, TQueryData, TQueryKey>,
  options: NoInfer<
    ObserverOptionsInput<TQueryFnData, TError, TData, TQueryData, TQueryKey>
  >,
): Promise<QueryObserverResult<TData, TError>> {
  const defaultedOptions = client.defaultQueryOptions(options)
  const queryCache = client.getQueryCache()
  const query = queryCache.build(client, defaultedOptions)

  return new Promise((resolve, reject) => {
    // Data always arrives with an `updated` event, whether it was fetched or set. Other events, such as
    // `observerAdded`, can come while the query still has its old data.
    const unsubscribe = queryCache.subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.query === query &&
        query.state.data !== undefined
      ) {
        // This can throw. The listener then stays, so that the fetch still settles the promise.
        resolve(observer.createResultReader(defaultedOptions).getSnapshot())
        unsubscribe()
      }
    })

    query.fetch(defaultedOptions).catch(reject).finally(unsubscribe)
  })
}

/**
 * Checks whether an observer should fetch its query, because it mounts or because its options
 * changed. A mounting observer fetches for the initial load, unless the query is in an error state
 * with `retryOnMount: false`, or because the query has data and `refetchOnMount` asks for a refetch.
 * An observer that is already mounted fetches a stale query if it was disabled or had another query.
 * @param query - The query to check.
 * @param options - The observer options.
 * @param prevQuery - The query before the options changed, only for an observer that is mounted.
 * @param prevOptions - The observer options before the change.
 * @returns `true` if the query should fetch.
 */
function shouldFetch(
  query: Query<any, any, any, any>,
  options: QueryObserverOptionsBase<any, any, any, any, any>,
  prevQuery?: Query<any, any, any, any> | false,
  prevOptions?: QueryObserverOptionsBase<any, any, any, any, any>,
): boolean {
  if (prevQuery) {
    return (
      (query !== prevQuery ||
        resolveValue(prevOptions?.enabled, query) === false) &&
      isStale(query, options)
    )
  }

  return query.state.data === undefined
    ? isStale(
        query,
        options,
        query.state.status === 'error' ? options.retryOnMount : 'always',
      )
    : shouldFetchOn(query, options, options.refetchOnMount)
}

/**
 * Checks whether a query should fetch for a `refetchOnMount`, `refetchOnWindowFocus`, or
 * `refetchOnReconnect` option.
 * @param query - The query to check.
 * @param options - The observer options.
 * @param field - The value of the option to check.
 * @returns `true` if the query is enabled, not static, and the option is `'always'`, or is not
 * `false` and the query is stale.
 */
function shouldFetchOn(
  query: Query<any, any, any, any>,
  options: QueryObserverOptionsBase<any, any, any, any, any>,
  field: (typeof options)['refetchOnMount'],
): boolean {
  return (
    resolveValue(options.enabled, query) !== false &&
    resolveValue(options.staleTime, query) !== 'static' &&
    isStale(query, options, field)
  )
}

/**
 * Checks whether a query is stale for the given observer options.
 * @param query - The query to check.
 * @param options - The observer options, whose `enabled` and `staleTime` are used.
 * @param field - The value of an option that can decide alone: with `false` an enabled query is never
 * stale, with `'always'` it always is.
 * @returns `true` if the query is enabled and its data is stale for `staleTime`.
 */
function isStale(
  query: Query<any, any, any, any>,
  options: QueryObserverOptionsBase<any, any, any, any, any>,
  field?: (typeof options)['refetchOnMount'],
): boolean {
  const value =
    resolveValue(options.enabled, query) !== false &&
    field &&
    resolveValue(field, query)

  return (
    value === 'always' ||
    (value !== false &&
      query.isStaleByTime(resolveValue(options.staleTime, query)))
  )
}
