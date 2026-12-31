import { replaceEqualDeep, subscribeToSnapshot } from '@tanstack/query-core'
import { createValueAccessor, readAccessor } from './accessor.js'
import { BaseController } from './controllers/BaseController.js'
import type {
  Mutation,
  MutationFilters,
  MutationState,
  QueryClient,
} from '@tanstack/query-core'
import type { ReactiveControllerHost } from 'lit'
import type { Accessor, ValueAccessor } from './accessor.js'

type MutationTypeFromResult<TResult> = [TResult] extends [
  MutationState<
    infer TData,
    infer TError,
    infer TVariables,
    infer TOnMutateResult
  >,
]
  ? Mutation<TData, TError, TVariables, TOnMutateResult>
  : Mutation

/**
 * Options accepted by `useMutationState`.
 * @template TResult - The type of each selected value. Defaults to
 * `MutationState`, whose `error` is typed as `DefaultError | null`.
 * @template TMutation - The type of the mutation passed to `select`. When
 * `TResult` is a `MutationState`, it is derived from its type parameters,
 * otherwise it is `Mutation`.
 */
export type MutationStateOptions<
  TResult = MutationState,
  TMutation extends Mutation<any, any, any, any> =
    MutationTypeFromResult<TResult>,
> = {
  /** Filters used to select mutations from the mutation cache. */
  filters?: Accessor<MutationFilters>
  /** Maps each matching mutation to the value returned by the accessor. */
  select?: (mutation: TMutation) => TResult
}

/**
 * Accessor returned by `useMutationState`.
 *
 * Call the accessor or read its `current` property to get the selected state for
 * matching mutations.
 */
export type MutationStateAccessor<TResult> = ValueAccessor<Array<TResult>> & {
  /** Removes the controller from its Lit host and unsubscribes observers. */
  destroy: () => void
}

class MutationStateController<
  TResult,
  TMutation extends Mutation<any, any, any, any>,
> extends BaseController<Array<TResult>> {
  private queryClient: QueryClient | undefined
  private unsubscribe: (() => void) | undefined
  private isOutdated = false

  constructor(
    host: ReactiveControllerHost,
    private readonly options: MutationStateOptions<TResult, TMutation>,
    queryClient?: QueryClient,
  ) {
    super(host, [], queryClient)

    if (!queryClient) {
      return
    }

    this.queryClient = queryClient
    this.result = this.computeState()
  }

  protected override onConnected(): void {
    if (!this.syncClient()) {
      this.setMutationState([])
      return
    }

    this.subscribe()
    this.setMutationState(this.computeState())
  }

  protected override onDisconnected(): void {
    this.unsubscribe?.()
    this.unsubscribe = undefined
    this.syncClient()
  }

  protected override onHostUpdate(): void {
    this.syncClient()

    if (
      !this.shouldRefreshOnHostUpdate() &&
      this.unsubscribe &&
      !this.isOutdated
    ) {
      return
    }

    this.setMutationState(this.computeState())
  }

  protected override onQueryClientChanged(): void {
    if (!this.syncClient()) {
      this.setMutationState([])
      return
    }

    if (this.connectedState) {
      this.subscribe()
      this.setMutationState(this.computeState())
    }
  }

  override get current(): Array<TResult> {
    // The batched update may not have run yet, so read the latest value
    if (this.unsubscribe && this.isOutdated) {
      this.setResultOnRead(replaceEqualDeep(this.result, this.computeState()))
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
      () =>
        this.setMutationState(
          this.isOutdated ? this.computeState() : this.result,
        ),
    )
  }

  private setMutationState(next: Array<TResult>): void {
    this.setResult(replaceEqualDeep(this.result, next))
  }

  private shouldRefreshOnHostUpdate(): boolean {
    return (
      typeof this.options.filters === 'function' ||
      typeof this.options.select === 'function'
    )
  }

  private computeState(): Array<TResult> {
    if (!this.queryClient) {
      return []
    }

    const filters = this.options.filters
      ? readAccessor(this.options.filters)
      : undefined

    const select = this.options.select
    const mutations = this.queryClient.getMutationCache().findAll(filters)

    const state = mutations.map((mutation) => {
      if (select) {
        return select(mutation as TMutation)
      }

      return mutation.state as TResult
    })
    this.isOutdated = false
    return state
  }
}

/**
 * Creates a Lit reactive controller that selects state from matching mutations
 * in the mutation cache.
 *
 * When `options.filters` is a function, it is re-read during host updates so
 * the selection can follow reactive host state. If `queryClient` is omitted,
 * the controller resolves the client from the nearest connected
 * `QueryClientProvider`.
 *
 * Without `select`, the accessor returns the `MutationState` of each matching
 * mutation. To type the mutation passed to `select`, pass a typed
 * `MutationState` as the first type argument. This only sets the type, it
 * doesn't check that the filters match mutations of that type.
 * @template TResult - The type of each selected value. Defaults to
 * `MutationState`, whose `error` is typed as `DefaultError | null`.
 * @template TMutation - The type of the mutation passed to `select`. When
 * `TResult` is a `MutationState`, it is derived from its type parameters,
 * otherwise it is `Mutation`.
 * @param host - The Lit reactive controller host that owns the mutation cache
 * subscription.
 * @param options - Mutation state filters and optional selector.
 * @param queryClient - Optional explicit query client. Provide this for
 * controllers that should not resolve a client from Lit context.
 * @returns An accessor for the selected mutation state array.
 * @example
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { useMutationState } from '@tanstack/lit-query'
 *
 * class PendingUploads extends LitElement {
 *   private readonly uploads = useMutationState(this, {
 *     filters: { mutationKey: ['upload'], status: 'pending' },
 *     select: (mutation) => mutation.state.variables as File,
 *   })
 *
 *   render() {
 *     return html`<span>${this.uploads().length} uploads pending</span>`
 *   }
 * }
 * ```
 */
export function useMutationState<
  TResult = MutationState,
  TMutation extends Mutation<any, any, any, any> =
    MutationTypeFromResult<TResult>,
>(
  host: ReactiveControllerHost,
  options: MutationStateOptions<TResult, TMutation> = {},
  queryClient?: QueryClient,
): MutationStateAccessor<TResult> {
  const controller = new MutationStateController(host, options, queryClient)
  return Object.assign(
    createValueAccessor(() => controller.current),
    {
      destroy: () => controller.destroy(),
    },
  )
}
