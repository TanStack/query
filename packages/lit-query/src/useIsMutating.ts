import { subscribeToSnapshot } from '@tanstack/query-core'
import { createValueAccessor, readAccessor } from './accessor.js'
import { BaseController } from './controllers/BaseController.js'
import type { MutationFilters, QueryClient } from '@tanstack/query-core'
import type { ReactiveControllerHost } from 'lit'
import type { Accessor, ValueAccessor } from './accessor.js'

/**
 * Accessor returned by `useIsMutating`.
 *
 * Call the accessor or read its `current` property to get the number of
 * currently pending mutations that match the filters.
 */
export type IsMutatingAccessor = ValueAccessor<number> & { destroy: () => void }

class IsMutatingController extends BaseController<number> {
  private queryClient: QueryClient | undefined
  private unsubscribe: (() => void) | undefined
  private isOutdated = false

  constructor(
    host: ReactiveControllerHost,
    private readonly filters: Accessor<Omit<MutationFilters, 'status'>> = {},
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
    this.syncClient()

    // A filter function can depend on host state, so always read it again
    if (
      typeof this.filters !== 'function' &&
      this.unsubscribe &&
      !this.isOutdated
    ) {
      return
    }

    this.setResult(this.computeValue())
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

  override get current(): number {
    // The batched update may not have run yet, so read the latest value
    if (this.unsubscribe && this.isOutdated) {
      this.setResultOnRead(this.computeValue())
    }

    return super.current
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

    const cache = this.queryClient.getMutationCache()
    this.unsubscribe = subscribeToSnapshot(
      (listener) =>
        cache.subscribe(() => {
          this.isOutdated = true
          listener()
        }),
      () => this.setResult(this.isOutdated ? this.computeValue() : this.result),
    )
  }

  private computeValue(): number {
    if (!this.queryClient) {
      return 0
    }

    const value = this.queryClient.isMutating(readAccessor(this.filters))
    this.isOutdated = false
    return value
  }
}

/**
 * Creates a Lit reactive controller that tracks how many matching mutations are
 * currently pending.
 *
 * When `filters` is a function, it is re-read during host updates so the count
 * can follow reactive host state. If `queryClient` is omitted, the controller
 * resolves the client from the nearest connected `QueryClientProvider`.
 * @param host - The Lit reactive controller host that owns the cache
 * subscription.
 * @param filters - Mutation filters, or a getter that returns mutation filters.
 * @param queryClient - Optional explicit query client. Provide this for
 * controllers that should not resolve a client from Lit context.
 * @returns An accessor for the current number of matching pending mutations.
 * @example
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { useIsMutating } from '@tanstack/lit-query'
 *
 * class MutationStatus extends LitElement {
 *   private readonly savesPending = useIsMutating(this, {
 *     mutationKey: ['save-project'],
 *   })
 *
 *   render() {
 *     return html`<span>${this.savesPending()} saves pending</span>`
 *   }
 * }
 * ```
 */
export function useIsMutating(
  host: ReactiveControllerHost,
  filters: Accessor<Omit<MutationFilters, 'status'>> = {},
  queryClient?: QueryClient,
): IsMutatingAccessor {
  const controller = new IsMutatingController(host, filters, queryClient)
  return Object.assign(
    createValueAccessor(() => controller.current),
    {
      destroy: () => controller.destroy(),
    },
  )
}
