import type {
  DefaultOptions as CoreDefaultOptions,
  DefaultError,
  DehydrateOptions,
  HydrateOptions,
  MutationCache,
  MutationObserverOptions,
  OmitKeyof,
  Query,
  QueryCache,
  QueryKey,
} from '@tanstack/query-core'
import type { ComputedRef, Ref, UnwrapRef } from 'vue'

type Primitive = string | number | boolean | bigint | symbol | undefined | null
type UnwrapLeaf =
  | Primitive
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- leaves every function-like value, including constructors, unwrapped
  | Function
  | Date
  | Error
  | RegExp
  | Map<any, any>
  | WeakMap<any, any>
  | Set<any>
  | WeakSet<any>

/** A plain value or a reactive getter (`() => T`) that returns one. */
export type MaybeGetter<T> = T | (() => T)

/**
 * A plain value, a `Ref`, or a `ComputedRef`. Accepting this instead of a bare `T` lets a composable take
 * either a reactive or a static value for a given option — see the [Reactivity guide](../../reactivity.md).
 */
export type MaybeRef<T> = Ref<T> | ComputedRef<T> | T

/**
 * A {@link MaybeRef}, or a reactive getter (`() => T`). Reactive getters are a lighter-weight alternative to
 * `computed` for deriving a value from other reactive state — see the
 * [Reactivity guide](../../reactivity.md#using-derived-state-inside-queries).
 */
export type MaybeRefOrGetter<T> = MaybeRef<T> | (() => T)

/**
 * Like {@link MaybeRef}, but applied recursively to every property of `T` — so each field of an options object
 * (for example, an entry inside a `queryKey` array) can independently be a plain value or a `ref`, not just the
 * object as a whole.
 */
export type MaybeRefDeep<T> = MaybeRef<
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- keeps every function-like value, including constructors, as it is
  T extends Function
    ? T
    : T extends object
      ? {
          [Property in keyof T]: MaybeRefDeep<T[Property]>
        }
      : T
>

/**
 * Rejects `unknown`, collapsing it to `never` — used to keep generic inference from silently widening.
 * @internal
 */
export type NoUnknown<T> = Equal<unknown, T> extends true ? never : T

/**
 * Type-level equality check between `TTargetA` and `TTargetB`.
 * @internal
 */
export type Equal<TTargetA, TTargetB> =
  (<T>() => T extends TTargetA ? 1 : 2) extends <T>() => T extends TTargetB
    ? 1
    : 2
    ? true
    : false

/** The inverse of {@link MaybeRefDeep} — recursively unwraps any `Ref`s in `T` back to their plain value types. */
export type DeepUnwrapRef<T> = T extends UnwrapLeaf
  ? T
  : T extends Ref<infer U>
    ? DeepUnwrapRef<U>
    : T extends {}
      ? {
          [Property in keyof T]: DeepUnwrapRef<T[Property]>
        }
      : UnwrapRef<T>

// Options typed for `@tanstack/query-core` keep the key as written, so their callbacks would be typed with the `ref`,
// but at runtime they receive the unwrapped key.
/**
 * Rejects a `queryKey` that contains a `ref`.
 * @internal
 */
export type RefFreeQueryKey<TQueryKey> = [DeepUnwrapRef<TQueryKey>] extends [
  TQueryKey,
]
  ? unknown
  : { queryKey?: never }

/**
 * The `vue-query`-specific `shallow` option, accepted by query and mutation options.
 */
export type ShallowOption = {
  /**
   * Return data in a shallow ref object (it is `false` by default). It can be set to `true` to return data in a shallow ref object, which can improve performance if your data does not need to be deeply reactive.
   */
  shallow?: boolean
}

/**
 * The options of a mutation. Same as {@link MutationObserverOptions} from `@tanstack/query-core`, minus the
 * internal `_defaulted` flag, plus the `shallow` option.
 */
export type MutationOptions<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
> = OmitKeyof<
  MutationObserverOptions<TData, TError, TVariables, TOnMutateResult>,
  '_defaulted'
> &
  ShallowOption & {
    /**
     * Set to `true` to throw mutation errors to the nearest error boundary.
     * A predicate receives the error and decides whether to throw.
     * @defaultValue false
     */
    throwOnError?: boolean | ((error: TError) => boolean)
  }

/**
 * The default options of a `QueryClient`, applied to every query (`queries`), mutation
 * (`mutations`), `hydrate`, and `dehydrate` call unless overridden. Query and mutation defaults also
 * accept the `shallow` option.
 */
export interface DefaultOptions<TError = DefaultError> {
  /**
   * Default options applied to every query, unless overridden per-query. Also accepts the
   * `shallow` option.
   */
  queries?: CoreDefaultOptions<TError>['queries'] &
    ShallowOption & {
      throwOnError?: ThrowOnError<unknown, TError, unknown, QueryKey>
    }
  /**
   * Default options applied to every mutation, unless overridden per-mutation. Also accepts the
   * `shallow` option.
   */
  mutations?: MutationOptions<unknown, TError, unknown, unknown>
  /**
   * Default options used when hydrating queries and mutations; see {@link HydrateOptions}.
   */
  hydrate?: HydrateOptions['defaultOptions']
  /**
   * Default options used when dehydrating the client's caches; see {@link DehydrateOptions}.
   */
  dehydrate?: DehydrateOptions
}

/**
 * The options of `new QueryClient()`: the `queryCache` and `mutationCache` to use, and the
 * `defaultOptions` for its queries and mutations.
 */
export interface QueryClientConfig {
  /**
   * The `QueryCache` to use. A new one is created if omitted.
   */
  queryCache?: QueryCache
  /**
   * The `MutationCache` to use. A new one is created if omitted.
   */
  mutationCache?: MutationCache
  /**
   * The default options of the queries and mutations of this `QueryClient`.
   */
  defaultOptions?: DefaultOptions
}

/** A boolean or predicate that sends query errors to the nearest error boundary. */
export type ThrowOnError<
  TQueryFnData,
  TError,
  TQueryData,
  TQueryKey extends QueryKey,
> =
  | boolean
  | ((
      error: TError,
      query: Query<TQueryFnData, TError, TQueryData, TQueryKey>,
    ) => boolean)
