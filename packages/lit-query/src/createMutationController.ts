import { MutationObserver } from '@tanstack/query-core'
import { createValueAccessor, readAccessor } from './accessor.js'
import { createMissingQueryClientError } from './context.js'
import { BaseController } from './controllers/BaseController.js'
import { renderResult } from './render.js'
import type {
  DefaultError,
  MutateFunction,
  MutationObserverOptions,
  MutationObserverResult,
  QueryClient,
} from '@tanstack/query-core'
import type { ReactiveControllerHost } from 'lit'
import type { Accessor, ValueAccessor } from './accessor.js'
import type { RendererResult, ResultRenderers } from './render.js'

/**
 * Options accepted by `createMutationController`.
 *
 * This is the Lit adapter shape for `MutationObserverOptions`. Pass it directly
 * or through an `Accessor` when the options depend on Lit host state.
 */
export type CreateMutationOptions<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
> = MutationObserverOptions<TData, TError, TVariables, TOnMutateResult>

/**
 * Accessor returned by `createMutationController`.
 *
 * Call the accessor or read its `current` property to get the latest mutation
 * result. The attached methods delegate to the active mutation observer.
 */
export type MutationResultAccessor<TData, TError, TVariables, TOnMutateResult> =
  ValueAccessor<
    MutationObserverResult<TData, TError, TVariables, TOnMutateResult>
  > & {
    /**
     * Starts the mutation and swallows the returned promise.
     *
     * Throws synchronously if no `QueryClient` can be resolved. A disconnected
     * host keeps using its last client.
     */
    mutate: (
      ...args: Parameters<
        MutateFunction<TData, TError, TVariables, TOnMutateResult>
      >
    ) => void
    /**
     * Starts the mutation and returns the observer promise.
     *
     * Rejects if no `QueryClient` can be resolved. A disconnected host keeps
     * using its last client.
     */
    mutateAsync: MutationObserverResult<
      TData,
      TError,
      TVariables,
      TOnMutateResult
    >['mutate']
    /** Resets the mutation observer to its idle state. */
    reset: MutationObserverResult<
      TData,
      TError,
      TVariables,
      TOnMutateResult
    >['reset']
    /** Removes the controller from its Lit host and unsubscribes observers. */
    destroy: () => void
    /** Renders the mutation result using the appropriate renderer from the given set, based on the result's `status`. Returns `undefined` if no renderer matches. */
    render: <
      TRenderers extends ResultRenderers<
        MutationObserverResult<TData, TError, TVariables, TOnMutateResult>
      >,
    >(
      renderers: TRenderers,
    ) => RendererResult<
      MutationObserverResult<TData, TError, TVariables, TOnMutateResult>,
      TRenderers
    >
  }

/**
 * Returns the result used while no `QueryClient` is available: `'idle'`, with a `mutate` that
 * rejects with the missing client error.
 * @returns A new result object in that state.
 */
function createIdleMutationResult<
  TData,
  TError,
  TVariables,
  TOnMutateResult,
>(): MutationObserverResult<TData, TError, TVariables, TOnMutateResult> {
  return {
    context: undefined,
    data: undefined,
    error: null,
    failureCount: 0,
    failureReason: null,
    isError: false,
    isIdle: true,
    isPending: false,
    isPaused: false,
    isSuccess: false,
    status: 'idle',
    submittedAt: 0,
    variables: undefined,
    mutate: () => Promise.reject(createMissingQueryClientError()),
    reset: () => undefined,
  }
}

class MutationController<
  TData,
  TError,
  TVariables,
  TOnMutateResult,
> extends BaseController<
  MutationObserverResult<TData, TError, TVariables, TOnMutateResult>
> {
  private readonly options: Accessor<
    CreateMutationOptions<TData, TError, TVariables, TOnMutateResult>
  >
  private observer:
    | MutationObserver<TData, TError, TVariables, TOnMutateResult>
    | undefined
  private unsubscribe: (() => void) | undefined
  private queryClient: QueryClient | undefined

  constructor(
    host: ReactiveControllerHost,
    options: Accessor<
      CreateMutationOptions<TData, TError, TVariables, TOnMutateResult>
    >,
    queryClient?: QueryClient,
  ) {
    super(host, createIdleMutationResult(), queryClient)
    this.options = options

    if (!queryClient) {
      return
    }

    if (typeof options === 'function') {
      return
    }

    const observer = new MutationObserver(
      queryClient,
      this.defaultOptions(queryClient),
    )
    this.queryClient = queryClient
    this.observer = observer
    this.result = observer.getCurrentResult()
  }

  protected override onConnected(): void {
    if (!this.syncClient()) {
      return
    }

    this.refreshOptions()
    this.subscribe()
    if (this.observer) {
      this.setResult(this.observer.getCurrentResult())
    }
  }

  protected override onDisconnected(): void {
    this.unsubscribeObserver()
  }

  protected override onHostUpdate(): void {
    if (typeof this.options === 'function') {
      this.refreshOptions()
    } else {
      this.syncClient()
    }
  }

  protected override onQueryClientChanged(): void {
    if (!this.connectedState) {
      return
    }

    if (!this.syncClient()) {
      this.clearObserver()
      return
    }

    this.refreshOptions()
    this.subscribe()
    if (this.observer) {
      this.setResult(this.observer.getCurrentResult())
    }
  }

  override destroy(): void {
    super.destroy()

    // A destroyed controller never reconnects, so the observer that is kept for
    // a move is no longer needed.
    if (!this.tryGetQueryClient()) {
      this.clearObserver()
    }
  }

  mutate = (
    ...args: Parameters<
      MutateFunction<TData, TError, TVariables, TOnMutateResult>
    >
  ): void => {
    const observer = this.getObserver()
    if (!observer) {
      throw createMissingQueryClientError()
    }

    void observer.mutate(args[0] as TVariables, args[1]).catch(() => {
      // Intentionally swallow in sync mutate path.
    })
  }

  mutateAsync: MutationObserverResult<
    TData,
    TError,
    TVariables,
    TOnMutateResult
  >['mutate'] = (...args) => {
    const observer = this.getObserver()
    if (!observer) {
      return Promise.reject(createMissingQueryClientError())
    }

    return observer.mutate(args[0] as TVariables, args[1])
  }

  reset: MutationObserverResult<
    TData,
    TError,
    TVariables,
    TOnMutateResult
  >['reset'] = () => {
    // Resets the kept observer if the client isn't resolved yet, so the previous
    // result doesn't come back after a move.
    this.syncClient()
    if (!this.observer) {
      return
    }

    this.observer.reset()
    this.setResult(this.observer.getCurrentResult())
  }

  private getObserver():
    | MutationObserver<TData, TError, TVariables, TOnMutateResult>
    | undefined {
    if (this.syncClient()) {
      return this.observer
    }

    // A disconnected host keeps using its last client. A connected host is
    // still resolving its client, or has none.
    return this.connectedState ? undefined : this.observer
  }

  private subscribe(): void {
    if (!this.observer) {
      return
    }

    if (this.unsubscribe) {
      return
    }

    this.unsubscribe = this.observer.subscribe((next) => {
      this.setResult(next)
    })
  }

  private unsubscribeObserver(): void {
    this.unsubscribe?.()
    this.unsubscribe = undefined
  }

  private clearObserver(): void {
    this.unsubscribeObserver()
    this.queryClient = undefined
    this.observer = undefined
    this.setResult(createIdleMutationResult())
  }

  private syncClient(): boolean {
    const nextClient = this.tryGetQueryClient()
    if (!nextClient) {
      // After a move, the client from context isn't available yet. Keep the
      // observer until 'onQueryClientChanged' knows which client to use.
      return false
    }

    if (nextClient === this.queryClient) {
      return true
    }

    this.unsubscribeObserver()
    this.queryClient = nextClient
    this.observer = new MutationObserver(
      this.queryClient,
      this.defaultOptions(this.queryClient),
    )
    this.setResult(this.observer.getCurrentResult())
    return true
  }

  private refreshOptions(): boolean {
    this.syncClient()
    if (!this.observer || !this.queryClient) {
      return false
    }

    this.observer.setOptions(this.defaultOptions())
    this.setResult(this.observer.getCurrentResult())
    return true
  }

  private defaultOptions(
    client = this.queryClient,
  ): MutationObserverOptions<TData, TError, TVariables, TOnMutateResult> {
    if (!client) {
      throw createMissingQueryClientError()
    }

    return client.defaultMutationOptions(readAccessor(this.options))
  }
}

/**
 * Creates a Lit reactive controller that subscribes the host to a mutation.
 *
 * The returned accessor is callable and also exposes `current`, `mutate`,
 * `mutateAsync`, `reset`, and `destroy`. When `options` is a function, it is
 * re-read during host updates so mutation options can follow reactive host
 * state.
 *
 * The result is kept when the host is disconnected, so moving the host doesn't
 * lose an in-flight mutation. While disconnected, `mutate`, `mutateAsync` and
 * `reset` keep using the last `QueryClient`, but the result doesn't follow the
 * mutation until the host reconnects. Callbacks passed to `mutate` or
 * `mutateAsync` don't run if the mutation settles while the host is
 * disconnected. The result is reset when the host reconnects with a different
 * `QueryClient` or without one. Call `reset` to clear it yourself.
 *
 * If `queryClient` is omitted, the controller resolves the client from the
 * nearest connected `QueryClientProvider`.
 * @param host - The Lit reactive controller host that owns the mutation
 * subscription.
 * @param options - Mutation observer options, or a getter that returns options.
 * @param queryClient - Optional explicit query client. Provide this for
 * controllers that should not resolve a client from Lit context.
 * @returns An accessor for the latest mutation result with mutation helper
 * methods.
 * @example
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { createMutationController } from '@tanstack/lit-query'
 *
 * class AddTodoForm extends LitElement {
 *   private readonly addTodo = createMutationController(this, {
 *     mutationFn: (title: string) =>
 *       fetch('/api/todos', { method: 'POST', body: JSON.stringify({ title }) }),
 *   })
 *
 *   render() {
 *     const mutation = this.addTodo()
 *
 *     return html`
 *       <button ?disabled=${mutation.isPending} @click=${() => this.addTodo.mutate('Ship docs')}>
 *         Add todo
 *       </button>
 *     `
 *   }
 * }
 * ```
 */
export function createMutationController<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
>(
  host: ReactiveControllerHost,
  options: Accessor<
    CreateMutationOptions<TData, TError, TVariables, TOnMutateResult>
  >,
  queryClient?: QueryClient,
): MutationResultAccessor<TData, TError, TVariables, TOnMutateResult> {
  const controller = new MutationController(host, options, queryClient)

  return Object.assign(
    createValueAccessor(() => controller.current),
    {
      mutate: controller.mutate,
      mutateAsync: controller.mutateAsync,
      reset: controller.reset,
      destroy: () => controller.destroy(),
      render: <
        TRenderers extends ResultRenderers<
          MutationObserverResult<TData, TError, TVariables, TOnMutateResult>
        >,
      >(
        renderers: TRenderers,
      ) => renderResult(controller.current, renderers),
    },
  )
}
