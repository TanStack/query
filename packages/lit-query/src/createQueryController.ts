import { QueryObserver } from '@tanstack/query-core'
import { createValueAccessor, readAccessor } from './accessor.js'
import { createMissingQueryClientError } from './context.js'
import { BaseController } from './controllers/BaseController.js'
import { QueryObserverResultTracker } from './queryObserverResultTracker.js'
import { renderResult } from './render.js'
import type {
  DefaultError,
  DefaultedQueryObserverOptions,
  DefinedQueryObserverResult,
  QueryClient,
  QueryKey,
  QueryObserverOptions,
  QueryObserverResult,
} from '@tanstack/query-core'
import type { ReactiveControllerHost } from 'lit'
import type { Accessor, ValueAccessor } from './accessor.js'
import type {
  DefinedInitialDataOptions,
  UndefinedInitialDataOptions,
} from './queryOptions.js'
import type { RendererResult, ResultRenderers } from './render.js'

/**
 * Options accepted by `createQueryController`.
 *
 * This is the Lit adapter shape for `QueryObserverOptions`. It can be passed
 * directly to `createQueryController`, or wrapped in an `Accessor` when the
 * options depend on Lit host state.
 */
export type CreateQueryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = QueryObserverOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey>

/**
 * Accessor returned by `createQueryController`.
 *
 * Call the accessor or read its `current` property to get the latest query
 * result. The attached methods delegate to the active query observer.
 */
export type QueryResultAccessor<TData, TError> = ValueAccessor<
  QueryObserverResult<TData, TError>
> & {
  /** Refetches the current query. */
  refetch: QueryObserverResult<TData, TError>['refetch']
  /** Resolves with an optimistic query result, fetching first when needed. */
  suspense: () => Promise<QueryObserverResult<TData, TError>>
  /** Removes the controller from its Lit host and unsubscribes observers. */
  destroy: () => void
  /** Renders the query result using the appropriate renderer from the given set, based on the result's `status`. Returns `undefined` if no renderer matches. */
  render: <
    TRenderers extends ResultRenderers<QueryObserverResult<TData, TError>>,
  >(
    renderers: TRenderers,
  ) => RendererResult<QueryObserverResult<TData, TError>, TRenderers>
}

/**
 * Accessor returned by `createQueryController` when `initialData` is known to
 * be defined.
 *
 * Same as {@link QueryResultAccessor}, except that the result's `data` is typed
 * as never `undefined`, and `render` only takes `success` and `error`
 * renderers.
 */
export type DefinedQueryResultAccessor<TData, TError> = ValueAccessor<
  DefinedQueryObserverResult<TData, TError>
> &
  Omit<
    QueryResultAccessor<TData, TError>,
    keyof ValueAccessor<unknown> | 'render'
  > & {
    /** Renders the query result using the appropriate renderer from the given set, based on the result's `status`. Returns `undefined` if no renderer matches. */
    render: <
      TRenderers extends ResultRenderers<
        DefinedQueryObserverResult<TData, TError>
      >,
    >(
      renderers: TRenderers,
    ) => RendererResult<DefinedQueryObserverResult<TData, TError>, TRenderers>
  }

/**
 * Returns the result used while no `QueryClient` is available: `'pending'` and idle, with methods
 * that reject with the missing client error.
 * @returns A new result object in that state.
 */
function createPendingQueryResult<TData, TError>(): QueryObserverResult<
  TData,
  TError
> {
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
      Promise.reject(createMissingQueryClientError())) as QueryObserverResult<
      TData,
      TError
    >['refetch'],
  } as unknown as QueryObserverResult<TData, TError>
}

class QueryController<
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey extends QueryKey,
> extends BaseController<QueryObserverResult<TData, TError>> {
  private readonly options: Accessor<
    CreateQueryOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey>
  >
  private observer:
    | QueryObserver<TQueryFnData, TError, TData, TQueryData, TQueryKey>
    | undefined
  private readonly resultTracker = new QueryObserverResultTracker<
    QueryObserverResult<TData, TError>
  >()
  private unsubscribe: (() => void) | undefined
  private queryClient: QueryClient | undefined

  constructor(
    host: ReactiveControllerHost,
    options: Accessor<
      CreateQueryOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey>
    >,
    queryClient?: QueryClient,
  ) {
    const initialClient = queryClient
    super(host, createPendingQueryResult(), queryClient)
    this.options = options

    if (!initialClient) {
      return
    }

    if (typeof options === 'function') {
      return
    }

    const defaulted = this.defaultOptions(initialClient)
    const observer = new QueryObserver(initialClient, defaulted)
    this.queryClient = initialClient
    this.observer = observer
    this.assignObserverResult(observer.getOptimisticResult(defaulted))
  }

  protected override onConnected(): void {
    if (!this.syncClient()) {
      return
    }

    this.refreshOptions()
    this.subscribe()
    this.observer?.updateResult()
    if (this.observer) {
      this.setObserverResult(this.observer.getCurrentResult())
    }
  }

  protected override onDisconnected(): void {
    this.unsubscribeObserver()
    this.syncClient()
  }

  protected override onHostUpdate(): void {
    if (typeof this.options !== 'function' && this.observer) {
      return
    }

    this.refreshOptions()
  }

  protected override onQueryClientChanged(): void {
    if (!this.syncClient()) {
      return
    }

    if (!this.connectedState) {
      return
    }

    this.refreshOptions()
    this.subscribe()
    this.observer?.updateResult()
    if (this.observer) {
      this.setObserverResult(this.observer.getCurrentResult())
    }
  }

  refetch: QueryObserverResult<TData, TError>['refetch'] = (...args) => {
    if (!this.applyOptions() || !this.observer) {
      return Promise.reject(createMissingQueryClientError())
    }

    return this.observer.refetch(...args)
  }

  suspense = async (): Promise<QueryObserverResult<TData, TError>> => {
    if (!this.syncClient() || !this.observer || !this.queryClient) {
      throw createMissingQueryClientError()
    }

    const options = this.defaultOptions(this.queryClient)
    this.observer.setOptions(options)
    const optimistic = this.observer.getOptimisticResult(options)
    if (options.enabled !== false && optimistic.isStale) {
      return this.observer.fetchOptimistic(options)
    }

    return optimistic
  }

  readCurrent(): QueryObserverResult<TData, TError> {
    if (this.observer) {
      this.assignObserverResult(this.observer.getCurrentResult())
    }

    return this.current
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
      this.resultTracker.reset()
      this.setResult(createPendingQueryResult())
      return false
    }

    if (nextClient === this.queryClient && this.observer) {
      return true
    }

    this.unsubscribeObserver()
    this.queryClient = nextClient
    const options = this.defaultOptions()
    this.observer = new QueryObserver(this.queryClient, options)
    this.setObserverResult(this.observer.getOptimisticResult(options))
    return true
  }

  private applyOptions(): boolean {
    if (!this.syncClient() || !this.observer) {
      return false
    }

    const options = this.defaultOptions(this.queryClient)
    this.observer.setOptions(options)
    return true
  }

  private refreshOptions(): boolean {
    if (!this.applyOptions() || !this.observer) {
      return false
    }

    this.setObserverResult(this.observer.getCurrentResult())
    return true
  }

  private assignObserverResult(
    result: QueryObserverResult<TData, TError>,
  ): void {
    const trackedResult = this.resultTracker.update(this.observer, result)
    if (trackedResult) {
      this.result = trackedResult
    }
  }

  private setObserverResult(result: QueryObserverResult<TData, TError>): void {
    const trackedResult = this.resultTracker.update(this.observer, result)
    if (trackedResult) {
      this.setResult(trackedResult)
    }
  }

  private defaultOptions(
    client = this.queryClient,
  ): DefaultedQueryObserverOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryData,
    TQueryKey
  > {
    const resolvedClient = client ?? this.tryGetQueryClient()
    if (!resolvedClient) {
      throw createMissingQueryClientError()
    }

    this.queryClient = resolvedClient
    const defaulted = resolvedClient.defaultQueryOptions(
      readAccessor(this.options),
    )
    ;(defaulted as { _optimisticResults?: 'optimistic' })._optimisticResults =
      'optimistic'
    return defaulted
  }
}

/**
 * Creates a Lit reactive controller that subscribes the host to a single query.
 *
 * This overload is selected when `initialData` is known to be defined, so the
 * resulting `data` is typed as never `undefined` (unless a `select` changes
 * `TData` to include `undefined`). At runtime, `data` is defined from the
 * host's first render, whether the client is passed explicitly or comes from a
 * `QueryClientProvider`, and whether `options` is an object or a getter. It is
 * still `undefined` if `select` throws on its first call, and it can be
 * `undefined` if the accessor is read before the host's first update.
 * @param host - The Lit reactive controller host that owns the query
 * subscription.
 * @param options - The {@link DefinedInitialDataOptions} to use, with
 * `initialData` known to be defined, or a getter that returns them. A getter
 * is re-read during host updates so query keys and options can follow
 * reactive host state.
 * @param queryClient - Optional explicit query client. If omitted, the
 * controller resolves the client from the nearest connected
 * `QueryClientProvider`.
 * @returns An accessor for the latest query result, typed so that `status` is
 * `success` or `error` (`status` never resolves to `pending` in this
 * overload's type, since `initialData` guarantees data upfront). The accessor
 * is callable and also exposes `current`, `refetch`, `suspense`, `destroy`,
 * and `render`.
 * @see {@link queryOptions} to share these options between
 * `createQueryController` and imperative APIs like `queryClient.query`.
 * @example
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { createQueryController } from '@tanstack/lit-query'
 *
 * class TodosView extends LitElement {
 *   // `data` is `Todo[]`, never `undefined`, thanks to `initialData` — even if a
 *   // refetch fails, so the list stays visible alongside the error.
 *   private readonly todos = createQueryController(this, {
 *     queryKey: ['todos'],
 *     queryFn: fetchTodos,
 *     initialData: [],
 *   })
 *
 *   render() {
 *     const query = this.todos()
 *
 *     return html`
 *       ${query.isError ? html`<span>Error: ${query.error.message}</span>` : null}
 *       <ul>${query.data.map((todo) => html`<li>${todo.title}</li>`)}</ul>
 *     `
 *   }
 * }
 * ```
 */
export function createQueryController<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  host: ReactiveControllerHost,
  options: Accessor<
    DefinedInitialDataOptions<TQueryFnData, TError, TData, TQueryKey>
  >,
  queryClient?: QueryClient,
): DefinedQueryResultAccessor<TData, TError>

/**
 * Creates a Lit reactive controller that subscribes the host to a single query.
 *
 * This overload is selected when `initialData` is omitted, may be `undefined`,
 * or is a function that may return `undefined`, so the resulting `data` can be
 * `undefined`.
 * @param host - The Lit reactive controller host that owns the query
 * subscription.
 * @param options - The {@link UndefinedInitialDataOptions} to use, or a
 * getter that returns them. A getter is re-read during host updates so query
 * keys and options can follow reactive host state.
 * @param queryClient - Optional explicit query client. If omitted, the
 * controller resolves the client from the nearest connected
 * `QueryClientProvider`.
 * @returns An accessor for the latest query result. `status` is `error` if
 * the query has an error from a fetch that failed after its retries or if
 * `select` threw, `success` if the query has cached data (even if `select`
 * returns `undefined`) or data from `placeholderData`, and `pending`
 * otherwise. The accessor is callable and also exposes `current`, `refetch`,
 * `suspense`, `destroy`, and `render`.
 * @see {@link queryOptions} to share these options between
 * `createQueryController` and imperative APIs like `queryClient.query`.
 * @example
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { createQueryController } from '@tanstack/lit-query'
 *
 * class TodosView extends LitElement {
 *   private readonly todos = createQueryController(this, {
 *     queryKey: ['todos'],
 *     queryFn: fetchTodos,
 *   })
 *
 *   render() {
 *     const query = this.todos()
 *
 *     if (query.isPending) return html`Loading...`
 *     if (query.isError) return html`<span>Error: ${query.error.message}</span>`
 *
 *     return html`<ul>${query.data.map((todo) => html`<li>${todo.title}</li>`)}</ul>`
 *   }
 * }
 * ```
 */
export function createQueryController<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  host: ReactiveControllerHost,
  options: Accessor<
    UndefinedInitialDataOptions<TQueryFnData, TError, TData, TQueryKey>
  >,
  queryClient?: QueryClient,
): QueryResultAccessor<TData, TError>

/**
 * Creates a Lit reactive controller that subscribes the host to a single query.
 *
 * Fallback overload for options whose `initialData` presence isn't statically
 * known — for example, an object typed as {@link CreateQueryOptions} rather
 * than an object literal. Prefer one of the other overloads when possible,
 * since they infer whether `data` can be `undefined` from `initialData`
 * directly.
 * @param host - The Lit reactive controller host that owns the query
 * subscription.
 * @param options - The {@link CreateQueryOptions} to use, or a getter that
 * returns them. A getter is re-read during host updates so query keys and
 * options can follow reactive host state.
 * @param queryClient - Optional explicit query client. If omitted, the
 * controller resolves the client from the nearest connected
 * `QueryClientProvider`.
 * @returns An accessor for the latest query result. `status` is `error` if
 * the query has an error from a fetch that failed after its retries or if
 * `select` threw, `success` if the query has cached data (even if `select`
 * returns `undefined`) or data from `placeholderData`, and `pending`
 * otherwise. The accessor is callable and also exposes `current`, `refetch`,
 * `suspense`, `destroy`, and `render`.
 * @see {@link queryOptions} to share these options between
 * `createQueryController` and imperative APIs like `queryClient.query`.
 * @example
 * Options that depend on host state are passed as a getter:
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { createQueryController } from '@tanstack/lit-query'
 *
 * class TodoView extends LitElement {
 *   static properties = { todoId: { type: Number } }
 *
 *   todoId = 1
 *
 *   private readonly todo = createQueryController(this, () => ({
 *     queryKey: ['todo', this.todoId],
 *     queryFn: () => fetchTodo(this.todoId),
 *   }))
 *
 *   render() {
 *     const query = this.todo()
 *
 *     if (query.isPending) return html`Loading...`
 *     if (query.isError) return html`<span>Error: ${query.error.message}</span>`
 *
 *     return html`<h1>${query.data.title}</h1>`
 *   }
 * }
 * ```
 */
export function createQueryController<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  host: ReactiveControllerHost,
  options: Accessor<
    CreateQueryOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey>
  >,
  queryClient?: QueryClient,
): QueryResultAccessor<TData, TError>

export function createQueryController(
  host: ReactiveControllerHost,
  options: Accessor<CreateQueryOptions>,
  queryClient?: QueryClient,
):
  | QueryResultAccessor<unknown, DefaultError>
  | DefinedQueryResultAccessor<unknown, DefaultError> {
  const controller = new QueryController(host, options, queryClient)

  return Object.assign(
    createValueAccessor(() => controller.readCurrent()),
    {
      refetch: controller.refetch,
      suspense: controller.suspense,
      destroy: () => controller.destroy(),
      render: <
        TRenderers extends ResultRenderers<
          QueryObserverResult<unknown, DefaultError>
        >,
      >(
        renderers: TRenderers,
      ) => renderResult(controller.readCurrent(), renderers),
    },
  )
}
