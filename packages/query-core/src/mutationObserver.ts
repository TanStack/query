import { Mutation, defaultMutationOptions, initialState } from './mutation'
import { Subscribable } from './subscribable'
import { hashKeyByOptions, shallowEqualObjects } from './utils'
import type { Action } from './mutation'
import type { QueryClient } from './queryClient'
import type {
  DefaultError,
  MutateOptions,
  MutationFunctionContext,
  MutationObserverOptions,
  MutationObserverResult,
} from './types'
import type { Identity } from './utils'

// TYPES

type MutationObserverListener<TData, TError, TVariables, TOnMutateResult> = (
  result: MutationObserverResult<TData, TError, TVariables, TOnMutateResult>,
) => void

// CLASS

/**
 * Observes a single mutation and derives a `MutationObserverResult` from it.
 * A framework hook like `useMutation` creates one `MutationObserver` per hook
 * call, keeps it stable across re-renders, calls `setOptions` when the options
 * passed to the hook change, subscribes to it to re-render on updates, and
 * reads `getCurrentResult()` for the value to return. Calling `mutate()`
 * builds a new underlying `Mutation` in the `MutationCache` and executes it.
 * @example
 * ```ts
 * const observer = new MutationObserver(queryClient, {
 *   mutationFn: (variables: { title: string }) => addPost(variables),
 * })
 * ```
 */
export class MutationObserver<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
> extends Subscribable<
  MutationObserverListener<TData, TError, TVariables, TOnMutateResult>
> {
  options!: MutationObserverOptions<TData, TError, TVariables, TOnMutateResult>

  /** @internal */
  client: QueryClient
  #currentMutation?: Mutation<TData, TError, TVariables, TOnMutateResult>
  #mutateOptions?: MutateOptions<TData, TError, TVariables, TOnMutateResult>
  #currentResult!: MutationObserverResult<
    TData,
    TError,
    TVariables,
    TOnMutateResult
  >

  constructor(
    client: QueryClient,
    options: MutationObserverOptions<
      TData,
      TError,
      TVariables,
      TOnMutateResult
    >,
  ) {
    super()

    this.client = client
    this.setOptions(options)
    this.#updateResult()
  }

  /**
   * Updates the observer's options.
   *
   * If the new `mutationKey` differs from the previous one (and both were
   * defined), the observer is reset, detaching it from the mutation it was
   * observing. Otherwise, if the currently observed mutation is still
   * `pending`, its options are updated in place except for `scope`. The
   * pending mutation keeps its place in the queue. A new scope applies
   * to the next `mutate` call.
   * @param options - The new mutation observer options. The observer applies the client's
   * mutation defaults and any defaults for the mutation key.
   * @example
   * ```ts
   * observer.setOptions({
   *   mutationFn: (variables: { title: string }) => addPost(variables),
   *   onSuccess: (data) => console.log(data),
   * })
   * ```
   */
  setOptions(
    options: MutationObserverOptions<
      TData,
      TError,
      TVariables,
      TOnMutateResult
    >,
  ) {
    const prevOptions = this.options as
      | MutationObserverOptions<TData, TError, TVariables, TOnMutateResult>
      | undefined
    const mutationCache = this.client.getMutationCache()
    this.options = defaultMutationOptions(this.client, options)
    if (
      prevOptions &&
      mutationCache.hasListeners() &&
      !shallowEqualObjects(this.options, prevOptions)
    ) {
      mutationCache.notify({
        type: 'observerOptionsUpdated',
        mutation: this.#currentMutation,
        observer: this,
      })
    }

    if (
      prevOptions?.mutationKey &&
      this.options.mutationKey &&
      hashKeyByOptions(
        prevOptions.mutationKey,
        mutationCache.config.mutationKey,
      ) !==
        hashKeyByOptions(
          this.options.mutationKey,
          mutationCache.config.mutationKey,
        )
    ) {
      this.reset()
    } else if (this.#currentMutation?.state.status === 'pending') {
      this.#currentMutation.setOptions({
        ...this.options,
        scope: this.#currentMutation.options.scope,
      })
    }
  }

  protected override onSubscribe(): void {
    if (this.#currentMutation) {
      this.#currentMutation.addObserver(this)

      this.#updateResult()
    }
  }

  protected override destroy(): void {
    this.#currentMutation?.removeObserver(this)
  }

  /**
   * Updates the observer's result when the observed mutation changes, calls the callbacks passed to
   * `mutate` if a run has settled, and notifies the listeners.
   * @internal
   * @param type - The type of the action that has changed the mutation.
   */
  onUpdate(
    type?: Action<TData, TError, TVariables, TOnMutateResult>['type'],
  ): void {
    this.#updateResult()

    // First trigger the mutate callbacks
    // Snapshot mutateOptions before dispatching — a callback (e.g. onSuccess)
    // may call mutate() again, which overwrites this.#mutateOptions in place.
    // Without the snapshot, onSettled would fire with the *next* mutation's
    // options but the *current* mutation's data/variables.
    const mutateOptions = this.#mutateOptions
    const {
      error,
      variables,
      context: onMutateResult,
      data,
      status,
    } = this.#currentResult
    // Both have to match: the status is still `error` while a run that a callback has started is
    // retried, and the observer can already watch another mutation when this event arrives.
    if (
      type === status &&
      status !== 'pending' &&
      mutateOptions &&
      this.hasListeners()
    ) {
      const context = {
        client: this.client,
        meta: this.options.meta,
        mutationKey: this.options.mutationKey,
      } satisfies MutationFunctionContext

      try {
        if (status === 'success') {
          mutateOptions.onSuccess?.(data, variables, onMutateResult, context)
        } else {
          mutateOptions.onError?.(error, variables, onMutateResult, context)
        }
      } catch (e) {
        void Promise.reject(e)
      }
      try {
        mutateOptions.onSettled?.(
          data,
          error,
          variables,
          onMutateResult,
          context,
        )
      } catch (e) {
        void Promise.reject(e)
      }
    }

    // Then trigger the listeners
    for (const listener of this.listeners) {
      listener(this.#currentResult)
    }
  }

  /**
   * Returns the observer's current result, derived from the observed
   * mutation's state (or the default, `idle` state if no mutation has been
   * built yet, e.g. before the first `mutate()` call or after `reset()`).
   * @returns The observer's latest result.
   */
  getCurrentResult(): MutationObserverResult<
    TData,
    TError,
    TVariables,
    TOnMutateResult
  > {
    return this.#currentResult
  }

  // Arrow functions, because every result hands out `reset` and `mutate` without the observer

  /**
   * Detaches the observer from the mutation it is currently observing (if
   * any) and resets the observed result back to its default, `idle` state.
   *
   * This does not cancel an in-flight mutation; the mutation itself keeps
   * running to completion and its own callbacks still fire, but this
   * observer stops reflecting its state and a subsequent `mutate()` call
   * will build a brand new mutation.
   * @see {@link MutationObserver#mutate}
   * @example
   * ```ts
   * observer.reset()
   * ```
   */
  reset = (Object as Identity)((): void => {
    // reset needs to remove the observer from the mutation because there is no way to "get it back"
    // another mutate call will yield a new mutation!
    this.#currentMutation?.removeObserver(this)
    this.#currentMutation = undefined
    this.onUpdate()
  })

  /**
   * Builds a new `Mutation` in the `MutationCache` using the observer's
   * current options, detaches this observer from any previously observed
   * mutation, attaches it to the new one, and executes it with the given
   * variables.
   *
   * The optional per-call `options` (`onSuccess`/`onError`/`onSettled`) are
   * invoked once the mutation settles, in addition to any callbacks defined
   * on the observer's own options.
   * @param variables - The variables passed to the `mutationFn`.
   * @param options - Per-call `onSuccess`, `onError`, and `onSettled` callbacks.
   * @returns A promise that resolves with the mutation's data, or rejects with its error.
   * @example
   * ```ts
   * await observer.mutate(
   *   { title: 'New post' },
   *   { onSuccess: (data) => console.log(data) },
   * )
   * ```
   */
  mutate = (Object as Identity)(
    (
      variables: TVariables,
      options?: MutateOptions<TData, TError, TVariables, TOnMutateResult>,
    ): Promise<TData> => {
      // First, because a listener of the `added` event can call `mutate` too
      const mutation = Mutation.build(this.client, this.options)

      this.#mutateOptions = options

      this.#currentMutation?.removeObserver(this)

      this.#currentMutation = mutation

      mutation.addObserver(this)

      return mutation.execute(variables)
    },
  )

  #updateResult(): void {
    const state = this.#currentMutation?.state ?? initialState

    this.#currentResult = {
      ...state,
      isPending: state.status === 'pending',
      isSuccess: state.status === 'success',
      isError: state.status === 'error',
      isIdle: state.status === 'idle',
      mutate: this.mutate,
      reset: this.reset,
    } as MutationObserverResult<TData, TError, TVariables, TOnMutateResult>
  }
}
