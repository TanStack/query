import { QueriesObserver, replaceEqualDeep } from '@tanstack/query-core'
import { createValueAccessor, readAccessor } from './accessor.js'
import { createMissingQueryClientError } from './context.js'
import { BaseController } from './controllers/BaseController.js'
import type {
  DefaultError,
  DefinedQueryObserverResult,
  OmitKeyof,
  QueriesObserverOptions,
  QueryClient,
  QueryFunction,
  QueryKey,
  QueryObserverOptions,
  QueryObserverResult,
  ThrowOnError,
} from '@tanstack/query-core'
import type { ReactiveControllerHost } from 'lit'
import type { Accessor, ValueAccessor } from './accessor.js'

/**
 * Options for one query inside `createQueriesController`.
 *
 * This mirrors `QueryObserverOptions` and is used by the tuple inference that
 * maps each input query to its corresponding result.
 */
export type CreateQueriesInput<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = QueryObserverOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey>

type CreateQueriesInputForController<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = OmitKeyof<CreateQueriesInput<TQueryFnData, TError, TData, TQueryKey>, never>

type MAXIMUM_DEPTH = 20

type SkipTokenForCreateQueries = symbol

type GetCreateQueriesInput<T> = T extends {
  queryFnData: infer TQueryFnData
  error?: infer TError
  data: infer TData
}
  ? CreateQueriesInputForController<TQueryFnData, TError, TData>
  : T extends { queryFnData: infer TQueryFnData; error?: infer TError }
    ? CreateQueriesInputForController<TQueryFnData, TError>
    : T extends { data: infer TData; error?: infer TError }
      ? CreateQueriesInputForController<unknown, TError, TData>
      : T extends [infer TQueryFnData, infer TError, infer TData]
        ? CreateQueriesInputForController<TQueryFnData, TError, TData>
        : T extends [infer TQueryFnData, infer TError]
          ? CreateQueriesInputForController<TQueryFnData, TError>
          : T extends [infer TQueryFnData]
            ? CreateQueriesInputForController<TQueryFnData>
            : T extends {
                  queryFn?:
                    | QueryFunction<infer TQueryFnData, infer TQueryKey>
                    | SkipTokenForCreateQueries
                  select?: (data: any) => infer TData
                  throwOnError?: ThrowOnError<any, infer TError, any, any>
                }
              ? CreateQueriesInputForController<
                  TQueryFnData,
                  unknown extends TError ? DefaultError : TError,
                  unknown extends TData ? TQueryFnData : TData,
                  TQueryKey
                >
              : CreateQueriesInputForController

type GetDefinedOrUndefinedCreateQueriesResult<
  T,
  TData,
  TError = unknown,
> = T extends {
  initialData?: infer TInitialData
}
  ? unknown extends TInitialData
    ? QueryObserverResult<TData, TError>
    : TInitialData extends TData
      ? DefinedQueryObserverResult<TData, TError>
      : TInitialData extends () => infer TInitialDataResult
        ? unknown extends TInitialDataResult
          ? QueryObserverResult<TData, TError>
          : TInitialDataResult extends TData
            ? DefinedQueryObserverResult<TData, TError>
            : QueryObserverResult<TData, TError>
        : QueryObserverResult<TData, TError>
  : QueryObserverResult<TData, TError>

type GetCreateQueriesResult<T> = T extends {
  queryFnData: any
  error?: infer TError
  data: infer TData
}
  ? GetDefinedOrUndefinedCreateQueriesResult<T, TData, TError>
  : T extends { queryFnData: infer TQueryFnData; error?: infer TError }
    ? GetDefinedOrUndefinedCreateQueriesResult<T, TQueryFnData, TError>
    : T extends { data: infer TData; error?: infer TError }
      ? GetDefinedOrUndefinedCreateQueriesResult<T, TData, TError>
      : T extends [any, infer TError, infer TData]
        ? GetDefinedOrUndefinedCreateQueriesResult<T, TData, TError>
        : T extends [infer TQueryFnData, infer TError]
          ? GetDefinedOrUndefinedCreateQueriesResult<T, TQueryFnData, TError>
          : T extends [infer TQueryFnData]
            ? GetDefinedOrUndefinedCreateQueriesResult<T, TQueryFnData>
            : T extends {
                  queryFn?:
                    | QueryFunction<infer TQueryFnData, any>
                    | SkipTokenForCreateQueries
                  select?: (data: any) => infer TData
                  throwOnError?: ThrowOnError<any, infer TError, any, any>
                }
              ? GetDefinedOrUndefinedCreateQueriesResult<
                  T,
                  unknown extends TData ? TQueryFnData : TData,
                  unknown extends TError ? DefaultError : TError
                >
              : QueryObserverResult

type CreateQueriesOptions<
  T extends Array<any>,
  TResults extends Array<any> = [],
  TDepth extends ReadonlyArray<number> = [],
> = TDepth['length'] extends MAXIMUM_DEPTH
  ? Array<CreateQueriesInputForController>
  : T extends []
    ? []
    : T extends [infer Head]
      ? [...TResults, GetCreateQueriesInput<Head>]
      : T extends [infer Head, ...infer Tails]
        ? CreateQueriesOptions<
            [...Tails],
            [...TResults, GetCreateQueriesInput<Head>],
            [...TDepth, 1]
          >
        : ReadonlyArray<unknown> extends T
          ? T
          : T extends Array<
                CreateQueriesInputForController<
                  infer TQueryFnData,
                  infer TError,
                  infer TData,
                  infer TQueryKey
                >
              >
            ? Array<
                CreateQueriesInputForController<
                  TQueryFnData,
                  TError,
                  TData,
                  TQueryKey
                >
              >
            : Array<CreateQueriesInputForController>

/**
 * Tuple of query results inferred from the query inputs passed to
 * `createQueriesController`.
 */
export type CreateQueriesResults<
  T extends Array<any>,
  TResults extends Array<any> = [],
  TDepth extends ReadonlyArray<number> = [],
> = TDepth['length'] extends MAXIMUM_DEPTH
  ? Array<QueryObserverResult>
  : T extends []
    ? []
    : T extends [infer Head]
      ? [...TResults, GetCreateQueriesResult<Head>]
      : T extends [infer Head, ...infer Tails]
        ? CreateQueriesResults<
            [...Tails],
            [...TResults, GetCreateQueriesResult<Head>],
            [...TDepth, 1]
          >
        : { [K in keyof T]: GetCreateQueriesResult<T[K]> }

/**
 * Options accepted by `createQueriesController`.
 *
 * `queries` can be a static list or a getter that returns the current list.
 * `combine` can reshape the array of query results into a single value for the
 * returned accessor.
 */
export type CreateQueriesControllerOptions<
  TQueryOptions extends Array<any> = Array<any>,
  TCombinedResult = CreateQueriesResults<TQueryOptions>,
> = {
  /** Query options to observe, or a getter that returns the current options. */
  queries: Accessor<
    | readonly [...CreateQueriesOptions<TQueryOptions>]
    | readonly [
        ...{
          [K in keyof TQueryOptions]: GetCreateQueriesInput<TQueryOptions[K]>
        },
      ]
  >
  /** Optional function that combines the query result array into one value. */
  combine?: (result: CreateQueriesResults<TQueryOptions>) => TCombinedResult
}

/**
 * Accessor returned by `createQueriesController`.
 *
 * Call the accessor or read its `current` property to get the latest combined
 * value.
 */
export type QueriesResultAccessor<TCombinedResult> =
  ValueAccessor<TCombinedResult> & {
    /** Removes the controller from its Lit host and unsubscribes observers. */
    destroy: () => void
  }

/**
 * Returns the result used while no `QueryClient` is available: `'pending'` and idle, with methods
 * that reject with the missing client error.
 * @returns A new result object in that state.
 */
function createPendingQueryObserverResult(): QueryObserverResult {
  return {
    data: undefined,
    dataUpdatedAt: 0,
    error: null,
    errorUpdatedAt: 0,
    failureCount: 0,
    failureReason: null,
    errorUpdateCount: 0,
    isError: false,
    isFetched: false,
    isFetchedAfterMount: false,
    isFetching: false,
    isInitialLoading: false,
    isLoading: false,
    isLoadingError: false,
    isPaused: false,
    isPending: true,
    isPlaceholderData: false,
    isRefetchError: false,
    isRefetching: false,
    isStale: true,
    isEnabled: true,
    isSuccess: false,
    fetchStatus: 'idle',
    status: 'pending',
    refetch: (() =>
      Promise.reject(
        createMissingQueryClientError(),
      )) as QueryObserverResult['refetch'],
  } as unknown as QueryObserverResult
}

/**
 * Returns the result of a query used while no `QueryClient` is available: a `'success'` result with
 * the query's `initialData` (after `select`), or the pending result if there is no `initialData`.
 * @param query - The query options.
 * @returns The `'success'` result with `initialData`, or a pending one.
 */
function createPlaceholderQueryObserverResult(
  query: QueryObserverOptions,
): QueryObserverResult {
  const initialData =
    typeof query.initialData === 'function'
      ? query.initialData()
      : query.initialData

  if (initialData === undefined) {
    return createPendingQueryObserverResult()
  }

  const data = query.select ? query.select(initialData) : initialData
  const initialDataUpdatedAt =
    typeof query.initialDataUpdatedAt === 'function'
      ? query.initialDataUpdatedAt()
      : query.initialDataUpdatedAt

  return {
    ...createPendingQueryObserverResult(),
    data,
    dataUpdatedAt: initialDataUpdatedAt ?? Date.now(),
    isPending: false,
    isInitialLoading: false,
    isLoading: false,
    isSuccess: true,
    status: 'success',
  } as QueryObserverResult
}

/**
 * Reads the controller's options and defaults each query with the client.
 * @param optionsAccessor - The options, or a getter that returns them.
 * @param client - The client used to default the query options.
 * @returns The defaulted query options and the `combine` function.
 */
function resolveQueriesOptions<TCombinedResult>(
  optionsAccessor: Accessor<
    CreateQueriesControllerOptions<any, TCombinedResult>
  >,
  client: QueryClient,
): {
  queries: Array<QueryObserverOptions>
  combine: QueriesObserverOptions<TCombinedResult>['combine']
} {
  const resolvedOptions = readAccessor(optionsAccessor)
  const resolvedQueries = readAccessor(resolvedOptions.queries)
  const combine =
    resolvedOptions.combine as QueriesObserverOptions<TCombinedResult>['combine']

  return {
    queries: resolvedQueries.map((query) => {
      const defaulted = client.defaultQueryOptions(
        query as QueryObserverOptions,
      )
      ;(defaulted as { _optimisticResults?: 'optimistic' })._optimisticResults =
        'optimistic'
      return defaulted
    }),
    combine,
  }
}

class QueriesController<
  TQueryOptions extends Array<any>,
  TCombinedResult,
> extends BaseController<TCombinedResult> {
  private readonly options: Accessor<
    CreateQueriesControllerOptions<TQueryOptions, TCombinedResult>
  >
  private observer: QueriesObserver<TCombinedResult> | undefined
  private unsubscribe: (() => void) | undefined
  private queryClient: QueryClient | undefined
  private queries: Array<QueryObserverOptions> = []
  private combine: QueriesObserverOptions<TCombinedResult>['combine']
  private combinedResult: TCombinedResult | undefined
  private rawResult: Array<QueryObserverResult> = []
  private explicitInitializationError: unknown | undefined
  private placeholderInitialized = false
  private placeholderRetryableFailure = true

  constructor(
    host: ReactiveControllerHost,
    options: Accessor<
      CreateQueriesControllerOptions<TQueryOptions, TCombinedResult>
    >,
    queryClient?: QueryClient,
  ) {
    super(host, [] as unknown as TCombinedResult, queryClient)
    this.options = options

    queueMicrotask(() => {
      this.placeholderRetryableFailure = false
    })

    if (!queryClient) {
      return
    }

    if (this.shouldRefreshOnHostUpdate()) {
      return
    }

    this.tryInitializeExplicitClient(queryClient)
  }

  protected override onConnected(): void {
    if (!this.syncClient()) {
      return
    }

    this.refreshOptions()
    this.subscribe()
  }

  protected override onDisconnected(): void {
    this.unsubscribeObserver()
    this.syncClient()
  }

  protected override onHostUpdate(): void {
    if (!this.shouldRefreshOnHostUpdate()) {
      return
    }

    if (!this.refreshOptions()) {
      this.setPlaceholderResult()
    }
  }

  protected override onQueryClientChanged(): void {
    if (!this.syncClient() || !this.connectedState) {
      return
    }

    this.refreshOptions()
    this.subscribe()
  }

  private subscribe(): void {
    if (!this.observer) {
      return
    }

    if (this.unsubscribe) {
      return
    }

    this.unsubscribe = this.observer.subscribe((next) => {
      this.setObserverResult(next)
    })
  }

  private tryInitializeExplicitClient(queryClient: QueryClient): boolean {
    try {
      const { queries, combine } = resolveQueriesOptions(
        this.options,
        queryClient,
      )
      this.queries = queries
      this.combine = combine
      const observer = new QueriesObserver(queryClient, this.queries, {
        combine: this.combine,
      })
      this.queryClient = queryClient
      this.observer = observer
      this.assignObserverResult(observer.getCurrentResult(), true)
      this.explicitInitializationError = undefined
      this.placeholderInitialized = true
      return true
    } catch (error) {
      // Retry after construction completes so late host fields used by
      // static queries/combine callbacks can finish initializing first.
      this.explicitInitializationError = error
      this.queryClient = undefined
      this.observer = undefined
      return false
    }
  }

  private retryExplicitInitializationIfNeeded(): boolean {
    if (!this.explicitInitializationError || this.shouldRefreshOnHostUpdate()) {
      return false
    }

    const explicitClient = this.tryGetQueryClient()
    if (!explicitClient) {
      return false
    }

    return this.tryInitializeExplicitClient(explicitClient)
  }

  private unsubscribeObserver(): void {
    this.unsubscribe?.()
    this.unsubscribe = undefined
  }

  private syncClient(): boolean {
    const nextClient = this.tryGetQueryClient()
    if (!nextClient) {
      this.unsubscribeObserver()
      this.queryClient = undefined
      this.observer = undefined
      this.queries = []
      this.combine = undefined
      this.combinedResult = undefined
      this.rawResult = []
      this.setPlaceholderResult()
      return false
    }

    if (nextClient === this.queryClient) {
      return true
    }

    this.unsubscribeObserver()
    this.queryClient = nextClient
    const { queries, combine } = this.readResolvedOptions()
    this.queries = queries
    this.combine = combine
    this.observer = new QueriesObserver(this.queryClient, this.queries, {
      combine: this.combine,
    })
    this.setObserverResult(this.observer.getCurrentResult(), true)
    this.placeholderInitialized = true
    return true
  }

  private refreshOptions(): boolean {
    if (!this.syncClient() || !this.observer) {
      return false
    }

    const { queries, combine } = this.readResolvedOptions()
    this.queries = queries
    this.combine = combine

    this.observer.setQueries(this.queries, {
      combine: this.combine,
    })

    this.setObserverResult(this.observer.getCurrentResult(), true)
    return true
  }

  private readResolvedOptions(client = this.queryClient): {
    queries: Array<QueryObserverOptions>
    combine: QueriesObserverOptions<TCombinedResult>['combine']
  } {
    if (!client) {
      throw createMissingQueryClientError()
    }

    return resolveQueriesOptions(
      this.options as Accessor<
        CreateQueriesControllerOptions<any, TCombinedResult>
      >,
      client,
    )
  }

  private shouldRefreshOnHostUpdate(): boolean {
    if (typeof this.options === 'function') {
      return true
    }

    return typeof this.options.queries === 'function'
  }

  private createResult(rawResult: Array<QueryObserverResult>): TCombinedResult {
    const trackedResult = this.trackResult(rawResult)
    const combine = this.combine

    if (!combine) {
      return trackedResult as TCombinedResult
    }

    this.combinedResult = replaceEqualDeep(
      this.combinedResult,
      combine(trackedResult),
    )

    return this.combinedResult
  }

  private assignObserverResult(
    rawResult: Array<QueryObserverResult>,
    force = false,
  ): void {
    if (!force && this.hasObserverResult(rawResult)) {
      return
    }

    this.rawResult = rawResult
    this.result = this.createResult(rawResult)
  }

  private setObserverResult(
    rawResult: Array<QueryObserverResult>,
    force = false,
  ): void {
    if (!force && this.hasObserverResult(rawResult)) {
      return
    }

    this.rawResult = rawResult
    this.setResult(this.createResult(rawResult))
  }

  private hasObserverResult(rawResult: Array<QueryObserverResult>): boolean {
    return (
      this.rawResult.length === rawResult.length &&
      rawResult.every((result, index) =>
        Object.is(this.rawResult[index], result),
      )
    )
  }

  private getCurrentObserverResults(): Array<QueryObserverResult> {
    if (!this.observer) {
      return []
    }

    return this.observer
      .getObservers()
      .map((observer) => observer.getCurrentResult())
  }

  private trackResult(
    rawResult: Array<QueryObserverResult>,
  ): Array<QueryObserverResult> {
    if (!this.observer) {
      return rawResult
    }

    const observers = this.observer.getObservers()
    const trackedProps = new Set<keyof QueryObserverResult>()

    return rawResult.map((result, index) => {
      const resultObserver = observers[index]

      if (!resultObserver || resultObserver.options.notifyOnChangeProps) {
        return result
      }

      return resultObserver.trackResult(result, (accessedProp) => {
        // Synchronize even short-circuit reads, once per property and snapshot.
        if (!trackedProps.has(accessedProp)) {
          trackedProps.add(accessedProp)
          observers.forEach((observer) => {
            observer.trackProp(accessedProp)
          })
        }
      })
    })
  }

  private static createPlaceholderResult<TCombinedResult>(
    optionsAccessor: Accessor<
      CreateQueriesControllerOptions<any, TCombinedResult>
    >,
  ): TCombinedResult {
    const resolvedOptions = readAccessor(optionsAccessor)
    const queries = readAccessor(resolvedOptions.queries)
    const placeholders = queries.map((query) =>
      createPlaceholderQueryObserverResult(query as QueryObserverOptions),
    )
    return (
      resolvedOptions.combine
        ? resolvedOptions.combine(placeholders)
        : placeholders
    ) as TCombinedResult
  }

  readCurrent(): TCombinedResult {
    if (this.retryExplicitInitializationIfNeeded()) {
      return this.current
    }

    if (this.explicitInitializationError && !this.placeholderRetryableFailure) {
      throw this.explicitInitializationError
    }

    if (!this.queryClient && !this.observer && !this.placeholderInitialized) {
      try {
        // Early reads can happen during class-field initialization, before
        // accessors referenced by queries/combine are ready. Retry normally
        // after construction finishes and only surface errors after that point.
        this.setPlaceholderResult()
      } catch (error) {
        if (!this.placeholderRetryableFailure) {
          throw error
        }
      }
    }

    if (this.observer) {
      this.assignObserverResult(this.getCurrentObserverResults())
    }

    return this.current
  }

  private setPlaceholderResult(): void {
    this.rawResult = []
    this.result = QueriesController.createPlaceholderResult(this.options)
    this.placeholderInitialized = true
  }
}

/**
 * Creates a Lit reactive controller that subscribes the host to multiple
 * queries.
 *
 * The returned accessor is callable and also exposes `current` and `destroy`.
 * When `options` or `options.queries` is a function, it is re-read during host
 * updates so the query list can follow reactive host state.
 *
 * By default, accessed result properties are tracked across all queries, even
 * when a render or `combine` function short-circuits. Tracking is synchronized
 * once per property for each result snapshot. Each query's `notifyOnChangeProps`
 * option can override automatic notification selection.
 *
 * If `queryClient` is omitted, the controller resolves the client from the
 * nearest connected `QueryClientProvider`.
 * @param host - The Lit reactive controller host that owns the queries
 * subscription.
 * @param options - Queries controller options, or a getter that returns options.
 * @param queryClient - Optional explicit query client. Provide this for
 * controllers that should not resolve a client from Lit context.
 * @returns An accessor for the latest query results, or the value returned by
 * `combine`.
 * @example
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { createQueriesController } from '@tanstack/lit-query'
 *
 * class DashboardView extends LitElement {
 *   private readonly dashboard = createQueriesController(this, {
 *     queries: [
 *       { queryKey: ['stats'], queryFn: fetchStats },
 *       { queryKey: ['projects'], queryFn: fetchProjects },
 *     ],
 *     combine: ([stats, projects]) => ({
 *       stats: stats.data,
 *       projects: projects.data ?? [],
 *       isPending: stats.isPending || projects.isPending,
 *     }),
 *   })
 *
 *   render() {
 *     const dashboard = this.dashboard()
 *     return html`<p>Projects: ${dashboard.projects.length}</p>`
 *   }
 * }
 * ```
 */
export function createQueriesController<
  TQueryOptions extends Array<any>,
  TCombinedResult = CreateQueriesResults<TQueryOptions>,
>(
  host: ReactiveControllerHost,
  options: Accessor<
    CreateQueriesControllerOptions<TQueryOptions, TCombinedResult>
  >,
  queryClient?: QueryClient,
): QueriesResultAccessor<TCombinedResult> {
  const controller = new QueriesController(host, options, queryClient)

  return Object.assign(
    createValueAccessor(() => controller.readCurrent()),
    {
      destroy: () => controller.destroy(),
    },
  )
}
