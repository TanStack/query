import { createValueAccessor, readAccessor } from './accessor.js'
import { BaseController } from './controllers/BaseController.js'
import type { QueryClient, QueryFilters } from '@tanstack/query-core'
import type { ReactiveControllerHost } from 'lit'
import type { Accessor, ValueAccessor } from './accessor.js'

/**
 * Accessor returned by `useIsFetching`.
 *
 * Call the accessor or read its `current` property to get the number of
 * currently fetching queries that match the filters.
 */
export type IsFetchingAccessor = ValueAccessor<number> & { destroy: () => void }

class IsFetchingController extends BaseController<number> {
  private queryClient: QueryClient | undefined
  private unsubscribe: (() => void) | undefined
  private watchObserver = false
  private watchObserverResults = false

  constructor(
    host: ReactiveControllerHost,
    private readonly filters: Accessor<Omit<QueryFilters, 'fetchStatus'>> = {},
    queryClient?: QueryClient,
  ) {
    super(host, 0, queryClient)

    if (!queryClient) {
      return
    }

    this.queryClient = queryClient
    this.result = this.computeValue()
  }

  protected override onConnected(): void {
    if (!this.syncClient()) {
      this.setResult(0)
      return
    }

    this.subscribe()
    this.setResult(this.computeValue())
  }

  protected override onDisconnected(): void {
    this.unsubscribe?.()
    this.unsubscribe = undefined
    this.syncClient()
  }

  protected override onHostUpdate(): void {
    if (typeof this.filters !== 'function') {
      return
    }

    this.setResult(this.syncClient() ? this.computeValue() : 0)
  }

  protected override onQueryClientChanged(): void {
    if (!this.syncClient()) {
      this.setResult(0)
      return
    }

    if (this.connectedState) {
      this.subscribe()
      this.setResult(this.computeValue())
    }
  }

  private syncClient(): boolean {
    const nextClient = this.tryGetQueryClient()
    if (!nextClient) {
      this.unsubscribe?.()
      this.unsubscribe = undefined
      this.queryClient = undefined
      return false
    }

    if (nextClient === this.queryClient) {
      return true
    }

    this.unsubscribe?.()
    this.unsubscribe = undefined
    this.queryClient = nextClient
    return true
  }

  private subscribe(): void {
    if (!this.queryClient) {
      return
    }

    if (this.unsubscribe) {
      return
    }

    this.unsubscribe = this.queryClient.getQueryCache().subscribe((event) => {
      switch (event.type) {
        case 'observerAdded':
        case 'observerRemoved':
        case 'observerOptionsUpdated':
          if (
            !this.watchObserver ||
            event.query.state.fetchStatus !== 'fetching'
          ) {
            return
          }
          break
        case 'observerResultsUpdated':
          if (
            !this.watchObserverResults ||
            event.query.state.fetchStatus !== 'fetching'
          ) {
            return
          }
          break
      }
      this.setResult(this.computeValue())
    })
  }

  private computeValue(): number {
    if (!this.queryClient) {
      return 0
    }

    const filters = readAccessor(this.filters)
    this.watchObserverResults = Boolean(
      typeof filters.stale === 'boolean' || filters.predicate,
    )
    this.watchObserver =
      this.watchObserverResults ||
      Boolean(filters.type && filters.type !== 'all')

    return this.queryClient.isFetching(filters)
  }
}

/**
 * Creates a Lit reactive controller that tracks how many matching queries are
 * currently fetching.
 *
 * When `filters` is a function, it is re-read during host updates so the count
 * can follow reactive host state. If `queryClient` is omitted, the controller
 * resolves the client from the nearest connected `QueryClientProvider`.
 * @param host - The Lit reactive controller host that owns the cache
 * subscription.
 * @param filters - Query filters, or a getter that returns query filters.
 * @param queryClient - Optional explicit query client. Provide this for
 * controllers that should not resolve a client from Lit context.
 * @returns An accessor for the current number of matching fetching queries.
 * @example
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { useIsFetching } from '@tanstack/lit-query'
 *
 * class TodosStatus extends LitElement {
 *   private readonly todosFetching = useIsFetching(this, {
 *     queryKey: ['todos'],
 *   })
 *
 *   render() {
 *     return html`<span>${this.todosFetching()} active todo fetches</span>`
 *   }
 * }
 * ```
 */
export function useIsFetching(
  host: ReactiveControllerHost,
  filters: Accessor<Omit<QueryFilters, 'fetchStatus'>> = {},
  queryClient?: QueryClient,
): IsFetchingAccessor {
  const controller = new IsFetchingController(host, filters, queryClient)
  return Object.assign(
    createValueAccessor(() => controller.current),
    {
      destroy: () => controller.destroy(),
    },
  )
}
