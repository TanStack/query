import { Removable } from './removable'
import { createRetryer } from './retryer'
import { hashKeyByOptions, noop, partialMatchKey } from './utils'
import type { MutationCache } from './mutationCache'
import type { MutationObserver } from './mutationObserver'
import type { QueryClient } from './queryClient'
import type { Retryer } from './retryer'
import type {
  DefaultError,
  MutationFunctionContext,
  MutationMeta,
  MutationOptions,
  MutationStatus,
} from './types'
import type { MutationFilters } from './utils'

// TYPES

interface MutationConfig<TData, TError, TVariables, TOnMutateResult> {
  client: QueryClient
  options: MutationOptions<TData, TError, TVariables, TOnMutateResult>
  state?: MutationState<TData, TError, TVariables, TOnMutateResult>
}

/**
 * The raw state stored on a `Mutation` instance. This is the underlying state
 * that observer results (e.g. `MutationObserverResult`) are derived from.
 */
export interface MutationState<
  TData = unknown,
  TError = DefaultError,
  TVariables = unknown,
  TOnMutateResult = unknown,
> {
  /**
   * The value returned by `onMutate`, if defined. Passed to `onSuccess`,
   * `onError` and `onSettled` as the mutation's context.
   */
  context: TOnMutateResult | undefined
  /**
   * The last successfully resolved data for the mutation.
   */
  data: TData | undefined
  /**
   * The error object for the mutation, if the last attempt resulted in an error.
   * - Defaults to `null`.
   */
  error: TError | null
  /**
   * The number of times the mutation function has failed for the current attempt.
   */
  failureCount: number
  /**
   * The reason the current attempt failed, as reported by the retryer.
   */
  failureReason: TError | null
  /**
   * Whether the mutation is currently paused (see network mode), or is
   * waiting for another mutation with the same `scope` to finish.
   */
  isPaused: boolean
  /**
   * The status of the mutation.
   */
  status: MutationStatus
  /**
   * The variables the mutation was last called with.
   */
  variables: TVariables | undefined
  /**
   * The timestamp for when the mutation was submitted.
   */
  submittedAt: number
}

interface FailedAction<TError> {
  type: 'failed'
  failureCount: number
  error: TError | null
}

interface PendingAction<TVariables, TOnMutateResult> {
  type: 'pending'
  isPaused: boolean
  variables?: TVariables
  context?: TOnMutateResult
}

interface SuccessAction<TData> {
  type: 'success'
  data: TData
}

interface ErrorAction<TError> {
  type: 'error'
  error: TError
}

interface PauseAction {
  type: 'pause'
}

interface ContinueAction {
  type: 'continue'
}

/**
 * The actions a mutation dispatches to update its state, e.g. when it starts, fails, pauses, or
 * succeeds.
 */
export type Action<TData, TError, TVariables, TOnMutateResult> =
  | ContinueAction
  | ErrorAction<TError>
  | FailedAction<TError>
  | PendingAction<TVariables, TOnMutateResult>
  | PauseAction
  | SuccessAction<TData>

/**
 * The state of a mutation that has not run yet: `'idle'`, with no data, error, or variables.
 */
export const initialState: MutationState<any, any, any, any> = {
  context: undefined,
  data: undefined,
  error: null,
  failureCount: 0,
  failureReason: null,
  isPaused: false,
  status: 'idle',
  variables: undefined,
  submittedAt: 0,
}

type MutationPatch<TData, TError, TVariables, TOnMutateResult> = {
  continue: { isPaused: false }
  pause: { isPaused: true }
  failed: { failureCount: number; failureReason: TError | null }
  pending:
    | (MutationState<TData, TError, TVariables, TOnMutateResult> & {
        status: 'pending'
      })
    | { context: TOnMutateResult }
  success: {
    data: TData
    error: null
    failureCount: 0
    failureReason: null
    isPaused: false
    status: 'success'
  }
  error: {
    data: undefined
    error: TError
    failureCount: number
    failureReason: TError
    isPaused: false
    status: 'error'
  }
}

// CLASS

let lastMutationId = 0

/**
 * Represents a single mutation attempt. A `Mutation` holds the mutation's
 * options, state (data/error/status), and the `MutationObserver`s currently
 * subscribed to it.
 *
 * Instances are created and managed internally by `MutationCache`; application
 * code typically interacts with mutations indirectly through `QueryClient` or
 * a framework hook like `useMutation`. Direct access to a `Mutation` instance
 * is possible via `mutationCache.find()`/`getAll()` for inspecting cache state.
 * @example
 * ```ts
 * const mutationCache = queryClient.getMutationCache()
 *
 * const mutation = mutationCache.find({ mutationKey: ['addPost'] })
 * ```
 */
export class Mutation<
  TData = unknown,
  TError = DefaultError,
  TVariables = unknown,
  TOnMutateResult = unknown,
> extends Removable<MutationMeta> {
  state: MutationState<TData, TError, TVariables, TOnMutateResult>
  options!: MutationOptions<TData, TError, TVariables, TOnMutateResult>
  readonly mutationId: number = ++lastMutationId

  #client: QueryClient
  protected observers: Array<MutationObserver<any, any, any, any>>
  #mutationCache: MutationCache
  #retryer?: Retryer<TData> | null
  // The ID of the scope the mutation was created with. It stays the same when the options change,
  // because the other mutations of the scope wait for this one.
  #scope: string | undefined

  /**
   * Creates a mutation with the client's defaults and adds it to the cache.
   * @param client - Supplies defaults and the mutation cache.
   * @param options - The options for the new mutation.
   * @param state - The initial state, for example when hydrating a paused mutation.
   * @returns The registered mutation.
   */
  static build<TData, TError, TVariables, TOnMutateResult>(
    client: QueryClient,
    options: MutationOptions<TData, TError, TVariables, TOnMutateResult>,
    state?: MutationState<TData, TError, TVariables, TOnMutateResult>,
  ): Mutation<TData, TError, TVariables, TOnMutateResult> {
    return new Mutation({
      client,
      options: defaultMutationOptions(client, options),
      state,
    })
  }

  constructor(
    config: MutationConfig<TData, TError, TVariables, TOnMutateResult>,
  ) {
    super()

    this.setOptions(config.options)
    this.observers = []
    this.#client = config.client
    this.#mutationCache = this.#client.getMutationCache()
    this.#scope = this.options.scope?.id
    // Always a new object, because `useMutationState` tells mutations apart by their states
    this.state = { ...(config.state ?? initialState) }
    this.scheduleGc()
    this.#mutationCache.add(this)
  }

  /**
   * Checks whether the mutation matches the filters. The cache asks the mutation, so that the
   * filter logic is only bundled with apps that create mutations.
   * @internal
   * @param filters - The filters to match.
   * @returns Whether the mutation matches.
   */
  matches({ exact, status, predicate, mutationKey }: MutationFilters): boolean {
    const keyConfig = this.#mutationCache.config.mutationKey
    const key = this.options.mutationKey

    return (
      (!status || this.state.status === status) &&
      (!mutationKey ||
        (!!key &&
          (exact
            ? hashKeyByOptions(key, keyConfig) ===
              hashKeyByOptions(mutationKey, keyConfig)
            : partialMatchKey(key, mutationKey, keyConfig?.equalityFn)))) &&
      (!predicate || predicate(this as Mutation<any, any, any, any>))
    )
  }

  // The first pending mutation of this mutation's scope, the only one of them that may run
  #nextInScope(): Mutation<any, any, any, any> | undefined {
    return this.#scope === undefined
      ? undefined
      : this.#mutationCache
          .getAll()
          .find(
            (mutation) =>
              mutation.state.status === 'pending' &&
              mutation.#scope === this.#scope,
          )
  }

  /**
   * Replaces the mutation's options. Their `gcTime` counts from the next time that garbage
   * collection is scheduled.
   * @internal
   * @param options - The new mutation options.
   */
  setOptions(
    options: MutationOptions<TData, TError, TVariables, TOnMutateResult>,
  ): void {
    this.options = options
  }

  /**
   * Subscribes an observer to the mutation, which is not garbage collected while it has one.
   * @internal
   * @param observer - The observer to add. Adding an observer that is already subscribed does
   * nothing.
   */
  addObserver(observer: MutationObserver<any, any, any, any>): void {
    if (!this.observers.includes(observer)) {
      this.observers.push(observer)
      this.scheduleGc()

      this.#mutationCache.notify({
        type: 'observerAdded',
        mutation: this,
        observer,
      })
    }
  }

  /**
   * Unsubscribes an observer from the mutation, and schedules garbage collection unless the mutation
   * was removed from the cache.
   * @internal
   * @param observer - The observer to remove. Removing an observer that isn't subscribed does
   * nothing.
   */
  removeObserver(observer: MutationObserver<any, any, any, any>): void {
    const index = this.observers.indexOf(observer)
    if (index !== -1) {
      this.observers.splice(index, 1)

      this.scheduleGc()

      this.#mutationCache.notify({
        type: 'observerRemoved',
        mutation: this,
        observer,
      })
    }
  }

  protected override optionalRemove() {
    if (!this.observers.length && this.state.status !== 'pending') {
      this.#mutationCache.remove(this)
    }
  }

  /**
   * Resumes a mutation that is currently paused or was restored from a
   * dehydrated, still-`pending` state.
   *
   * - If this mutation has an active retryer (it paused mid-attempt, e.g. due
   *   to the network mode or scope-based queuing), its retryer is resumed.
   * - Otherwise, if the mutation's status is still `pending` (e.g. it was
   *   dehydrated while an attempt was in flight and never got a retryer in
   *   this instance), `execute` is called again with the last known variables.
   * - Otherwise the mutation has already settled and this resolves immediately
   *   without running anything again.
   * @returns A promise that settles with the resumed mutation: it rejects if the mutation fails.
   * It resolves immediately if the mutation has already settled.
   * @see {@link Mutation#execute}
   * @example
   * ```ts
   * // typically driven by reconnect handling, e.g. queryClient.resumePausedMutations()
   * const mutation = mutationCache.find({ mutationKey: ['addPost'] })
   * await mutation?.continue()
   * ```
   */
  continue(): Promise<unknown> {
    // Without a retryer, the mutation was restored, or it has settled and must not run again
    return (
      this.#retryer?.continue() ??
      (this.state.status === 'pending'
        ? this.execute(this.state.variables!)
        : Promise.resolve())
    )
  }

  /**
   * Runs the mutation function for the given variables through a retryer, and
   * drives the mutation's state and lifecycle callbacks through to settlement.
   *
   * If this mutation's state is already `pending` when `execute` is called
   * (i.e. it was restored, still in-flight, from a dehydrated state), the
   * `onMutate` step is skipped; otherwise a `pending` action is dispatched
   * first, then the mutation cache's `onMutate` and the mutation's own
   * `onMutate` option are awaited in that order, and the resulting context is
   * stored. A mutation that is paused but can start now is then unpaused with
   * a `continue` action.
   *
   * The mutation function is then run (subject to `retry`/`retryDelay`/
   * `networkMode`, and to the mutation cache's scope-based serialization).
   * On success, the cache's `onSuccess`/`onSettled` callbacks run before the
   * mutation's own `onSuccess`/`onSettled` options, a `success` action is
   * dispatched, and the resolved data is returned. On failure, the same
   * cache-then-option ordering is used for `onError`/`onSettled`, but each of
   * those four callbacks is individually caught so that a throwing callback
   * cannot mask the original error; an `error` action is then dispatched and
   * the original error is re-thrown.
   * @param variables - The variables passed to the `mutationFn`.
   * @returns A promise that resolves with the mutation's data, or rejects with its error.
   * @see {@link Mutation#continue}
   * @example
   * ```ts
   * // Called internally by `MutationObserver.mutate` and `Mutation.continue` —
   * // applications normally trigger mutations through those, not this method.
   * const data = await mutation.execute(variables)
   * ```
   */
  async execute(variables: TVariables): Promise<TData> {
    const mutationFnContext = {
      client: this.#client,
      meta: this.options.meta,
      mutationKey: this.options.mutationKey,
    } satisfies MutationFunctionContext

    const retryer = (this.#retryer = createRetryer<TData, TError>(
      { ...this.options, retry: this.options.retry ?? 0 },
      () => {
        if (!this.options.mutationFn) {
          throw new Error('No mutationFn found')
        }

        return this.options.mutationFn(variables, mutationFnContext)
      },
      (failureCount, error) => {
        this.#dispatch(
          { type: 'failed', failureCount, error },
          { ...this.state, failureCount, failureReason: error },
        )
      },
      (isPaused) => {
        this.#dispatch(
          { type: isPaused ? 'pause' : 'continue' },
          { ...this.state, isPaused },
        )
      },
      () => (this.#nextInScope() ?? this) === this,
    ))

    try {
      // A restored mutation is already pending, and its onMutate ran before it was dehydrated
      if (this.state.status !== 'pending') {
        const isPaused = !retryer.canStart()
        this.#dispatch(
          { type: 'pending', variables, isPaused },
          {
            ...initialState,
            status: 'pending',
            variables,
            isPaused,
            submittedAt: Date.now(),
          },
        )
        // Notify cache callback
        if (this.#mutationCache.config.onMutate) {
          await this.#mutationCache.config.onMutate(
            variables,
            this as Mutation<unknown, unknown, unknown, unknown>,
            mutationFnContext,
          )
        }
        const context = await this.options.onMutate?.(
          variables,
          mutationFnContext,
        )
        if (context !== undefined) {
          this.#dispatch(
            { type: 'pending', variables, isPaused, context },
            { ...this.state, context },
          )
        }
      }
      // A new mutation that has to wait also reports the pause, like a query does
      const data = await retryer.start(
        this.state.isPaused && retryer.canStart(),
      )

      // Notify cache callback
      await this.#mutationCache.config.onSuccess?.(
        data,
        variables,
        this.state.context,
        this as Mutation<unknown, unknown, unknown, unknown>,
        mutationFnContext,
      )

      await this.options.onSuccess?.(
        data,
        variables,
        this.state.context!,
        mutationFnContext,
      )

      // Notify cache callback
      await this.#mutationCache.config.onSettled?.(
        data,
        null,
        variables,
        this.state.context,
        this as Mutation<unknown, unknown, unknown, unknown>,
        mutationFnContext,
      )

      await this.options.onSettled?.(
        data,
        null,
        variables,
        this.state.context,
        mutationFnContext,
      )

      this.#dispatch(
        { type: 'success', data },
        {
          ...this.state,
          data,
          // Another run, which a callback has started, can have failed before
          error: null,
          failureCount: 0,
          failureReason: null,
          isPaused: false,
          status: 'success',
        },
      )
      return data
    } catch (error) {
      try {
        // Notify cache callback
        await this.#mutationCache.config.onError?.(
          error as any,
          variables,
          this.state.context,
          this as Mutation<unknown, unknown, unknown, unknown>,
          mutationFnContext,
        )
      } catch (e) {
        void Promise.reject(e)
      }

      try {
        await this.options.onError?.(
          error as TError,
          variables,
          this.state.context,
          mutationFnContext,
        )
      } catch (e) {
        void Promise.reject(e)
      }

      try {
        // Notify cache callback
        await this.#mutationCache.config.onSettled?.(
          undefined,
          error as any,
          variables,
          this.state.context,
          this as Mutation<unknown, unknown, unknown, unknown>,
          mutationFnContext,
        )
      } catch (e) {
        void Promise.reject(e)
      }

      try {
        await this.options.onSettled?.(
          undefined,
          error as TError,
          variables,
          this.state.context,
          mutationFnContext,
        )
      } catch (e) {
        void Promise.reject(e)
      }

      this.#dispatch(
        { type: 'error', error: error as TError },
        {
          ...this.state,
          data: undefined,
          error: error as TError,
          failureCount: this.state.failureCount + 1,
          failureReason: error as TError,
          isPaused: false,
          status: 'error',
        },
      )
      throw error
    } finally {
      // A settled mutation can stay in the cache for minutes and must not keep its whole run in
      // memory. A callback can have started another run, which still needs its retryer.
      if (this.#retryer === retryer) {
        this.#retryer = null
      }
      const next = this.#nextInScope()
      if (next?.state.isPaused) {
        next.continue().catch(noop)
      }
      // A timer that ran out while the mutation was pending did not remove it
      this.scheduleGc()
    }
  }

  #dispatch<TAction extends Action<TData, TError, TVariables, TOnMutateResult>>(
    action: TAction,
    state: MutationState<TData, TError, TVariables, TOnMutateResult> &
      MutationPatch<
        TData,
        TError,
        TVariables,
        TOnMutateResult
      >[TAction['type']],
  ): void {
    this.state = state

    // A copy, so that an observer whose listener subscribes again is not updated twice
    this.observers.slice().forEach((observer) => {
      observer.onUpdate(action.type)
    })
    this.#mutationCache.notify({
      type: 'updated',
      mutation: this,
      action,
    })
  }
}

/**
 * Merges the client's default mutation options, the defaults set with `setMutationDefaults` for
 * the mutation key, and the given options.
 * @param client - The `QueryClient` that holds the defaults.
 * @param options - The mutation options passed by the caller.
 * @returns The defaulted options.
 */
export function defaultMutationOptions<
  T extends MutationOptions<any, any, any, any>,
>(client: QueryClient, options?: T): T {
  return {
    ...client.getDefaultOptions().mutations,
    ...(options?.mutationKey &&
      client.getMutationDefaults(options.mutationKey)),
    ...options,
  } as T
}
