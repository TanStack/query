import { notifyManager } from './notifyManager'
import { QueryObserver } from './queryObserver'
import { Subscribable } from './subscribable'
import { replaceEqualDeep, shallowEqualObjects } from './utils'
import type { QueryClient } from './queryClient'
import type {
  CanFetchOnQueryChange,
  ObserverOptionsInput,
  QueryObserverResultReader,
} from './queryObserver'
import type {
  DefaultedQueryObserverOptions,
  QueryObserverResult,
} from './types'

/**
 * Returns the items of `array1` that are not in `array2`.
 * @param array1 - The items to filter.
 * @param array2 - The items to exclude.
 * @returns A new array with the items of `array1` that are not in `array2`.
 */
function difference<T>(array1: Array<T>, array2: Array<T>): Array<T> {
  const excludeSet = new Set(array2)
  return array1.filter((x) => !excludeSet.has(x))
}

/**
 * Compares two arrays of results by position and field value.
 * @param result - The new results.
 * @param previous - The previous results, if available.
 * @returns Whether the results match.
 */
function equalResults(
  result: Array<QueryObserverResult>,
  previous: Array<QueryObserverResult> | undefined,
): boolean {
  return (
    result.length === previous?.length &&
    result.every((value, index) => shallowEqualObjects(value, previous[index]))
  )
}

type QueriesObserverListener = (result: Array<QueryObserverResult>) => void

type CombineFn<TCombinedResult> = (
  result: Array<QueryObserverResult>,
) => TCombinedResult

/** A cached reader for multiple query results and their combined value. */
export interface QueriesObserverResultReader<
  TCombinedResult,
> extends QueryObserverResultReader<Array<QueryObserverResult>> {
  /** Track result properties and combine the results with this reader's options. */
  combineResult: (result: Array<QueryObserverResult>) => TCombinedResult
}

/** A combined value, together with everything it was computed from. */
type CombineContext<TCombinedResult> = {
  readonly result?: Array<QueryObserverResult>
  readonly combine?: CombineFn<TCombinedResult>
  readonly value?: TCombinedResult
  readonly queryHashes?: Array<string>
}

/**
 * Options for a `QueriesObserver` that apply to all of its queries at once.
 */
export interface QueriesObserverOptions<
  TCombinedResult = Array<QueryObserverResult>,
> {
  /**
   * A function that combines the array of `QueryObserverResult`s (one per
   * observed query) into a single value. The combined value is memoized and
   * only recomputed when one of the underlying results, the query hashes, or
   * the `combine` function itself changes.
   *
   * Defaults to returning the array of `QueryObserverResult`s unchanged.
   */
  combine?: CombineFn<TCombinedResult>
}

/**
 * Controls automatic fetches and combining for a group of queries.
 * @internal
 */
export interface QueriesObserverReaderPolicy {
  /** Controls automatic fetches when switching or enabling a query. */
  canFetchOnQueryChange?: CanFetchOnQueryChange
  /** Return false to notify with raw results and keep the last combined value. */
  canCombine?: (results: Array<QueryObserverResult>) => boolean
}

/**
 * A `QueriesObserver` watches an array of queries at once, exposing them as
 * a single array of `QueryObserverResult`s (or, when a `combine` option is
 * given, as a combined value derived from that array). It manages one
 * internal `QueryObserver` per query, and is the primitive that framework
 * adapters (e.g. `useQueries`) build their hooks on top of.
 * @example
 * ```ts
 * const observer = new QueriesObserver(queryClient, [
 *   { queryKey: ['post', 1], queryFn: fetchPost },
 *   { queryKey: ['post', 2], queryFn: fetchPost },
 * ])
 *
 * const unsubscribe = observer.subscribe((result) => {
 *   console.log(result)
 * })
 * ```
 */
export class QueriesObserver<
  TCombinedResult = Array<QueryObserverResult>,
> extends Subscribable<QueriesObserverListener> {
  #client: QueryClient
  #result: Array<QueryObserverResult> = []
  #options?: QueriesObserverOptions<TCombinedResult>
  #observers: Array<QueryObserver> = []
  #combinedResult?: TCombinedResult
  #combineContext: CombineContext<TCombinedResult> = {}
  #updatingQueries = false
  #canCombine?: QueriesObserverReaderPolicy['canCombine']

  constructor(
    client: QueryClient,
    queries: Array<ObserverOptionsInput<any, any, any, any, any>>,
    options?: QueriesObserverOptions<TCombinedResult>,
  ) {
    super()

    this.#client = client

    this.setQueries(queries, options)
  }

  protected override onSubscribe(): void {
    if (this.listeners.size === 1) {
      this.#observers.forEach((observer) => this.#subscribeTo(observer))
    }
  }

  protected override onUnsubscribe(): void {
    if (!this.listeners.size) {
      this.destroy()
    }
  }

  /**
   * Stops observing all queries: clears all listeners and destroys every
   * underlying `QueryObserver` this observer manages.
   */
  destroy(): void {
    this.listeners = new Set()
    this.#observers.forEach((observer) => {
      observer.destroy()
    })
  }

  /**
   * Replaces the set of queries being observed. Existing `QueryObserver`s
   * are reused for queries that match an already-observed query hash;
   * observers for queries that are no longer present are destroyed, and new
   * observers are created and subscribed to for newly added queries.
   * @param queries - The options of the queries to observe.
   * @param options - Replaces the observer's options, e.g. its `combine` function.
   * @example
   * ```ts
   * observer.setQueries([
   *   { queryKey: ['post', 1], queryFn: fetchPost },
   *   { queryKey: ['post', 3], queryFn: fetchPost },
   * ])
   * ```
   */
  setQueries(
    queries: Array<ObserverOptionsInput>,
    options?: QueriesObserverOptions<TCombinedResult>,
  ): void {
    this.#setQueries(this.#findMatchingObservers(queries), options)
  }

  #setQueries(
    newObserverMatches: Array<QueryObserverMatch>,
    options?: QueriesObserverOptions<TCombinedResult>,
    canCombine?: QueriesObserverReaderPolicy['canCombine'],
  ): void {
    this.#options = options
    this.#canCombine = canCombine

    if (process.env.NODE_ENV !== 'production') {
      const queryHashes = newObserverMatches.map(
        (match) => match.defaultedQueryOptions.queryHash,
      )
      if (new Set(queryHashes).size !== queryHashes.length) {
        console.warn(
          '[QueriesObserver]: Duplicate Queries found. This might result in unexpected behavior.',
        )
      }
    }

    notifyManager.batch(() => {
      const prevObservers = this.#observers

      // Apply all options before combining or notifying with the new results.
      this.#updatingQueries = true
      try {
        newObserverMatches.forEach((match) => {
          if (match.reader) {
            match.reader.commit()
          } else {
            match.observer.setOptions(match.defaultedQueryOptions)
          }
        })
      } finally {
        this.#updatingQueries = false
      }

      const newObservers = newObserverMatches.map((match) => match.observer)
      const newResult = newObservers.map((observer) =>
        observer.getCurrentResult(),
      )

      const hasStructuralChange =
        prevObservers.length !== newObservers.length ||
        newObservers.some(
          (observer, index) => observer !== prevObservers[index],
        )

      if (!hasStructuralChange && equalResults(newResult, this.#result)) return

      this.#observers = newObservers
      this.#result = newResult

      if (hasStructuralChange && this.hasListeners()) {
        difference(prevObservers, newObservers).forEach((observer) => {
          observer.destroy()
        })
        difference(newObservers, prevObservers).forEach((observer) =>
          this.#subscribeTo(observer),
        )
      }

      this.#notify()
    })
  }

  /**
   * Returns the most recently computed array of `QueryObserverResult`s, one
   * per observed query, in the same order as the queries passed to the
   * constructor or `setQueries`.
   * @returns The current results.
   * @example
   * ```ts
   * const results = observer.getCurrentResult()
   * const data = results.map((result) => result.data)
   * ```
   */
  getCurrentResult(): Array<QueryObserverResult> {
    return this.#result
  }

  /**
   * Returns the underlying `Query` instances currently being observed, in
   * the same order as the queries passed to the constructor or `setQueries`.
   * @returns The observed queries.
   */
  getQueries() {
    return this.#observers.map((observer) => observer.getCurrentQuery())
  }

  /**
   * Returns the underlying `QueryObserver` instances this observer manages,
   * in the same order as the queries passed to the constructor or
   * `setQueries`.
   * @returns The managed query observers.
   */
  getObservers() {
    return this.#observers
  }

  /**
   * Creates a reader for the supplied queries and combine function. Reads keep
   * result and combine caches local until commit applies the queries and reuses
   * their computation state. Abandoned readers do not change active observers.
   * @param queries - The options of the queries to read and commit.
   * @param options - The combine function used for this reader.
   * @param policy - The fetch and combine policy for this read and commit.
   * @returns A reader with local snapshot and combine caches.
   */
  createResultReader(
    queries: Array<ObserverOptionsInput<any, any, any, any, any>>,
    options?: QueriesObserverOptions<TCombinedResult>,
    policy?: QueriesObserverReaderPolicy,
  ): QueriesObserverResultReader<TCombinedResult> {
    const matches = this.#findMatchingObservers(queries).map((match) => ({
      ...match,
      reader: match.observer.createResultReader(
        match.defaultedQueryOptions,
        policy?.canFetchOnQueryChange,
      ),
    }))
    const combine = options?.combine
    let context = this.#combineContext
    let result = this.#result

    return {
      getSnapshot: () => {
        const nextResult = matches.map((match) => match.reader.getSnapshot())
        if (!shallowEqualObjects(nextResult, result)) {
          result = nextResult
        }
        return result
      },
      combineResult: (input) => {
        if (!combine) {
          return this.#trackResult(input, matches) as any
        }
        // Notifications may have already combined these results.
        context = this.#combineResult(input, matches, combine, [
          this.#combineContext,
          context,
        ])
        return context.value
      },
      commit: () => {
        this.#combineContext = context
        this.#setQueries(matches, { combine }, policy?.canCombine)
        if (
          this.#options?.combine === combine &&
          equalResults(this.#result, context.result)
        ) {
          this.#combinedResult = context.value
        }
      },
    }
  }

  #trackResult(
    result: Array<QueryObserverResult>,
    matches: Array<QueryObserverMatch>,
  ) {
    const trackedProps = new Set<keyof QueryObserverResult>()

    return matches.map((match, index) => {
      const observerResult = result[index]!
      return !match.defaultedQueryOptions.notifyOnChangeProps
        ? match.observer.trackResult(observerResult, (accessedProp) => {
            // track property on all observers to ensure proper (synchronized) tracking (#7000)
            if (!trackedProps.has(accessedProp)) {
              trackedProps.add(accessedProp)
              matches.forEach((m) => {
                m.observer.trackProp(accessedProp)
              })
            }
          })
        : observerResult
    })
  }

  // Returns the first cached context that is still current, or combines the results.
  #combineResult(
    result: Array<QueryObserverResult>,
    matches: Array<QueryObserverMatch>,
    combine: CombineFn<TCombinedResult>,
    cached: Array<CombineContext<TCombinedResult>>,
  ): CombineContext<TCombinedResult> {
    const queryHashes = matches.map(
      (match) => match.defaultedQueryOptions.queryHash,
    )
    return (
      cached.find(
        (context) =>
          combine === context.combine &&
          equalResults(result, context.result) &&
          shallowEqualObjects(queryHashes, context.queryHashes),
      ) ?? {
        result,
        combine,
        value: replaceEqualDeep(
          cached.at(-1)!.value,
          combine(this.#trackResult(result, matches)),
        ),
        queryHashes,
      }
    )
  }

  #findMatchingObservers(
    queries: Array<ObserverOptionsInput>,
  ): Array<QueryObserverMatch> {
    const prevObserversMap = new Map<string | undefined, Array<QueryObserver>>()

    this.#observers.forEach((observer) => {
      const key = observer.options.queryHash
      const previousObservers = prevObserversMap.get(key)

      if (previousObservers) {
        previousObservers.push(observer)
      } else {
        prevObserversMap.set(key, [observer])
      }
    })

    return queries.map((options) => {
      const defaultedQueryOptions = this.#client.defaultQueryOptions(options)
      return {
        defaultedQueryOptions,
        observer:
          prevObserversMap.get(defaultedQueryOptions.queryHash)?.shift() ??
          new QueryObserver(this.#client, defaultedQueryOptions),
      }
    })
  }

  #subscribeTo(observer: QueryObserver): void {
    // Create the listener here, not in `setQueries`: a listener created there
    // keeps the previous observers, and their queries, alive (#12656)
    observer.subscribe((result) => {
      if (this.#updatingQueries) return

      const index = this.#observers.indexOf(observer)
      if (index !== -1) {
        if (this.#options?.combine) {
          // combine can read a property that it skipped on the previous call.
          this.#result = this.#observers.map((child) =>
            child.getCurrentResult(),
          )
        } else {
          this.#result = this.#result.slice()
          this.#result[index] = result
        }
        this.#notify()
      }
    })
  }

  #notify(): void {
    if (!this.hasListeners()) return

    const combine = this.#options?.combine
    if (combine && this.#canCombine?.(this.#result) !== false) {
      const { value } = (this.#combineContext = this.#combineResult(
        this.#result,
        this.#observers.map((observer) => ({
          defaultedQueryOptions:
            observer.options as DefaultedQueryObserverOptions,
          observer,
        })),
        combine,
        [this.#combineContext],
      ))
      if (value === this.#combinedResult) return
      this.#combinedResult = value
    }

    notifyManager.batch(() => {
      this.listeners.forEach((listener) => {
        listener(this.#result)
      })
    })
  }
}

type QueryObserverMatch = {
  defaultedQueryOptions: DefaultedQueryObserverOptions
  observer: QueryObserver
  reader?: QueryObserverResultReader<QueryObserverResult>
}
