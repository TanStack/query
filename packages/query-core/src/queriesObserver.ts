import { schedule } from './notifyManager'
import { QueryObserver } from './queryObserver'
import { Subscribable } from './subscribable'
import { replaceEqualDeep } from './utils'
import type { QueryClient } from './queryClient'
import type {
  CanFetchOnQueryChange,
  ObserverOptionsInput,
  QueryObserverResultReader,
} from './queryObserver'
import type { QueryObserverResult } from './types'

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

/** The results that a reader knows, and the last value that it combined. */
type QueriesState<TCombinedResult> = [
  result: Array<QueryObserverResult>,
  value?: TCombinedResult,
  // The function that combined `result` into `value`. It is missing if `value` is outdated.
  combined?: CombineFn<TCombinedResult>,
]

/**
 * Options for a `QueriesObserver` that apply to all of its queries at once.
 */
export interface QueriesObserverOptions<
  TCombinedResult = Array<QueryObserverResult>,
> {
  /**
   * A function that combines the array of `QueryObserverResult`s (one per
   * observed query) into a single value. The combined value is memoized and
   * only recomputed when one of the underlying results or the `combine`
   * function itself changes.
   *
   * With this function, all queries that change before the notify manager
   * flushes (by default in a microtask) are one update for the listeners.
   * If combining fails during an update, listeners receive the new results.
   * The next read retries `combine` and can throw without failing the queries.
   *
   * Defaults to returning the array of `QueryObserverResult`s unchanged.
   */
  combine?: CombineFn<TCombinedResult>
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
  /** @internal */
  client: QueryClient
  // By query hash. The key of a duplicate query is the observer of the same query before it.
  #observers = new Map<string | QueryObserver, QueryObserver>()
  // The state of the committed reader. Readers start with a copy of it.
  #state: QueriesState<TCombinedResult> = [[]]
  // Notifies about the changed result of an observer with the options of the committed reader.
  #update!: (observer: QueryObserver) => void

  constructor(
    client: QueryClient,
    queries: Array<ObserverOptionsInput<any, any, any, any, any>>,
    options?: QueriesObserverOptions<TCombinedResult>,
  ) {
    super()

    this.client = client

    this.setQueries(queries, options)
  }

  protected override onSubscribe(): void {
    this.#observers.forEach((observer) => {
      if (this.hasListeners() && !observer.hasListeners()) {
        // The listener must not refer to a list of observers, because that would keep
        // replaced observers and their queries alive (#12656).
        observer.subscribe(() => {
          this.#update(observer)
        })
      }
    })
  }

  /**
   * Stops observing all queries: clears all listeners and destroys every
   * underlying `QueryObserver` this observer manages. Also runs when the last
   * listener unsubscribes.
   */
  override destroy(): void {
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
    this.createResultReader(queries, options).commit()
  }

  /**
   * Returns the most recently computed array of `QueryObserverResult`s, one
   * per observed query, in the same order as the queries passed to the
   * constructor or `setQueries`. With `combine`, it includes a change as soon
   * as the notify manager has flushed.
   * @returns The current results.
   * @example
   * ```ts
   * const results = observer.getCurrentResult()
   * const data = results.map((result) => result.data)
   * ```
   */
  getCurrentResult(): Array<QueryObserverResult> {
    return this.#state[0]
  }

  /**
   * Returns the underlying `Query` instances currently being observed, in
   * the same order as the queries passed to the constructor or `setQueries`.
   * @returns The observed queries.
   */
  getQueries() {
    return this.getObservers().map((observer) => observer.getCurrentQuery())
  }

  /**
   * Returns the underlying `QueryObserver` instances this observer manages,
   * in the same order as the queries passed to the constructor or
   * `setQueries`.
   * @returns The managed query observers.
   */
  getObservers() {
    return [...this.#observers.values()]
  }

  /**
   * Creates a reader for the supplied queries and combine function. Reads keep
   * result and combine caches local until commit applies the queries and reuses
   * their computation state. Abandoned readers do not change active observers.
   * @param queries - The options of the queries to read and commit.
   * @param options - The combine function used for this reader.
   * @param skipCombine - Returns a truthy value for results that `combine` can't be called with. The
   * listeners are then notified without comparing the combined value.
   * @param canFetch - The fetch predicate for this read and commit.
   * @returns A reader with local snapshot and combine caches.
   */
  createResultReader(
    queries: Array<ObserverOptionsInput<any, any, any, any, any>>,
    options?: QueriesObserverOptions<TCombinedResult>,
    skipCombine?: (results: Array<QueryObserverResult>) => unknown,
    canFetch?: CanFetchOnQueryChange,
  ): QueriesObserverResultReader<TCombinedResult> {
    const combine = options?.combine
    const defaultedQueries = queries.map((query) =>
      this.client.defaultQueryOptions(query),
    )
    const lastByHash = new Map<string, QueryObserver>()
    const observersByKey = new Map<string | QueryObserver, QueryObserver>()
    const observers = defaultedQueries.map((query) => {
      const key = lastByHash.get(query.queryHash) ?? query.queryHash
      const observer =
        this.#observers.get(key) ?? new QueryObserver(this.client, query)
      lastByHash.set(query.queryHash, observer)
      observersByKey.set(key, observer)
      return observer
    })
    let readers:
      | Array<QueryObserverResultReader<QueryObserverResult>>
      | undefined
    let [result, value, combined] = this.#state
    // The same as `observersByKey`, but only after a commit.
    let committedObservers: typeof observersByKey | undefined

    // Stores results. Equal results keep their reference and their combined value.
    const setResult = (
      next = observers.map((observer) => observer.getCurrentResult()),
    ) => {
      if (
        next.length !== result.length ||
        next.some((entry, index) => entry !== result[index])
      ) {
        result = next
        combined = undefined
      }
      return result
    }

    // During render the observer still has the options from the previous commit.
    const trackResult = (input: Array<QueryObserverResult>) =>
      observers.map((observer, index) =>
        defaultedQueries[index]!.notifyOnChangeProps
          ? input[index]!
          : observer.trackResult(input[index]!),
      )

    const combineResult = (input: Array<QueryObserverResult>) => {
      if (!combine) {
        return trackResult(input) as any
      }
      if (combine !== combined) {
        value = replaceEqualDeep(value, combine(trackResult(input)))
        combined = combine
      }
      return value
    }

    // Without `changed`, it reads all results, because an observer does not notify about untracked
    // changes.
    const update = (changed?: QueryObserver) => {
      // A commit is still running, or another reader was committed before the flush.
      if (this.#observers !== committedObservers) {
        return
      }
      const [knownResult, knownValue, knownCombine] = this.#state
      if (changed) {
        result = [...result]
        result[observers.indexOf(changed)] = changed.getCurrentResult()
        combined = undefined
      } else {
        setResult()
      }
      let shouldNotify = this.hasListeners() && result !== knownResult
      if (
        shouldNotify &&
        combine &&
        !skipCombine?.(result) &&
        value === knownValue
      ) {
        try {
          // A failed combine has no valid previous value to compare against.
          shouldNotify = combineResult(result) !== knownValue || !knownCombine
        } catch {
          // Notify with the raw results so the next render can surface the error.
        }
      }
      this.#state = [result, value, combined]

      if (shouldNotify) {
        for (const listener of this.listeners) {
          listener(this.#state[0])
        }
      }
    }

    return {
      getSnapshot: () => {
        readers ??= observers.map((observer, index) =>
          observer.createResultReader(defaultedQueries[index]!, canFetch),
        )
        return setResult(readers.map((reader) => reader.getSnapshot()))
      },
      combineResult,
      commit: () => {
        if (process.env.NODE_ENV !== 'production') {
          const queryHashes = defaultedQueries.map((query) => query.queryHash)
          if (new Set(queryHashes).size !== queryHashes.length) {
            console.warn(
              '[QueriesObserver]: Duplicate Queries found. This might result in unexpected behavior.',
            )
          }
        }

        // Apply everything before combining or notifying with the new results. From here on, the
        // previous reader does not update anymore. A listener can commit another reader in between,
        // so nothing after this may replace what that reader has set.
        const previousObservers = this.#observers
        committedObservers = undefined
        this.#observers = observersByKey
        // `combine` gets all results, so it runs once for all queries that change before a flush.
        // Otherwise every change is an update and replaces only one result, because reading all of
        // them takes too long when many queries load at once.
        this.#update = combine ? () => schedule(update) : update
        try {
          previousObservers.forEach((observer, key) => {
            if (observersByKey.get(key) !== observer) {
              observer.destroy()
            }
          })
          observers.forEach((observer, index) => {
            if (readers) {
              readers[index]!.commit()
            } else {
              observer.setOptions(defaultedQueries[index]!, canFetch)
            }
          })
          this.onSubscribe()
        } finally {
          committedObservers = observersByKey
        }
        update()
      },
    }
  }
}
