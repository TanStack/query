import type {
  QueryObserverOptions as CoreQueryObserverOptions,
  DefaultError,
  InitialDataFunction,
  NonUndefinedGuard,
  QueryBooleanOption,
  QueryKey,
  QueryKeyWithDataTag,
  WithoutSkipToken,
} from '@tanstack/query-core'
import type {
  DeepUnwrapRef,
  MaybeRef,
  MaybeRefDeep,
  MaybeRefOrGetter,
  ShallowOption,
  ThrowOnError,
} from './types'

type QueryObserverOptions<
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey extends QueryKey,
> = CoreQueryObserverOptions<
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey
> & {
  /**
   * Set to `true` to send query errors to Vue's error handler.
   * A predicate receives the error and query and decides whether to throw.
   * With `notifyOnChangeProps: 'none'`, errors are not sent to the Vue error handler.
   * @defaultValue false
   */
  throwOnError?: ThrowOnError<TQueryFnData, TError, TQueryData, TQueryKey>
}

/** Options for a query key before Vue wraps them in refs. */
export type QueryDefaults<TQueryFnData, TError, TData, TQueryData> =
  WithoutSkipToken<
    Omit<
      QueryObserverOptions<TQueryFnData, TError, TData, TQueryData, QueryKey>,
      'queryKey'
    >
  > &
    ShallowOption

/**
 * `enabled` for Vue Query. A `ref` or `computed` is reactive, while a plain boolean isn't tracked on its own. A
 * zero-argument getter (`() => ...`) is reactive too: it is called while tracking dependencies. query-core's
 * `(query) => boolean` is kept as that callback and is not tracked by Vue — a `ref` read inside it is current
 * when core calls it, and a `ref` change does not by itself call it again. The two are told apart by the number
 * of declared parameters, so declare `query` as a required parameter.
 */
export type VueQueryEnabledOption<
  TQueryFnData,
  TError,
  TQueryData,
  TQueryKey extends QueryKey,
> =
  | MaybeRefOrGetter<boolean | undefined>
  | QueryBooleanOption<TQueryFnData, TError, TQueryData, TQueryKey>

/**
 * The plain, unwrapped options that `queryOptions` hands back, and what `useQuery`, `useQueries`, and the
 * `queryClient` methods see once `ref`s have been resolved. To pass options in, use
 * {@link UseQueryOptions}, which accepts the same options as `ref`s and `computed`s too.
 * @template TQueryFnData - The type your `queryFn` resolves to.
 * @template TError - The type of errors your `queryFn` may throw.
 * @template TData - The type `data` ends up as after `select` runs. Defaults to `TQueryFnData` when no
 * `select` is used.
 * @template TQueryData - The type of data stored in the cache, before `select` runs. Defaults to
 * `TQueryFnData` and can be configured independently of it.
 * @template TQueryKey - The type of your `queryKey`.
 */
export type QueryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = {
  [
    Property in keyof QueryObserverOptions<
      TQueryFnData,
      TError,
      TData,
      TQueryData,
      TQueryKey
    >
  ]: Property extends 'enabled'
    ? VueQueryEnabledOption<
        TQueryFnData,
        TError,
        TQueryData,
        DeepUnwrapRef<TQueryKey>
      >
    : Property extends 'queryKey'
      ? MaybeRefOrGetter<TQueryKey>
      : QueryObserverOptions<
          TQueryFnData,
          TError,
          TData,
          TQueryData,
          DeepUnwrapRef<TQueryKey>
        >[Property]
} & ShallowOption

// Widen the type of the symbol to enable type inference even if skipToken is not immutable.
type SkipTokenForUseQuery = symbol

/**
 * The options accepted by `queryOptions`, `useQuery`, and the other query hooks. `enabled` accepts a `ref`, a
 * plain boolean, or a zero-argument getter (`() => ...`): a `ref` or a getter is tracked, while a plain boolean
 * isn't tracked on its own. query-core's `(query) => boolean` callback is accepted too and is passed through
 * untracked. `queryKey` reacts through a `ref` or a reactive getter for the array itself, or `ref`s and reactive
 * getters as individual entries. Other options are read once when passed as a plain value, and stay reactive
 * when passed as a `ref` or a `computed`. Only `enabled` and `queryKey` read a function as a getter, so
 * `queryFn` reacts through a `computed`: a function there is the query function itself.
 *
 * If you instead pass a getter for the whole options object (`useQuery(() => ({ ... }))`), every option
 * inside it — including `staleTime`, `retry`, and `select` — is re-evaluated whenever the getter's own
 * reactive dependencies change, since the entire object is recomputed.
 *
 * `select` only re-runs when `data` changes, or when the `select` function's own reference changes. Since a
 * Vue `setup()` function runs only once per component instance, an inline `select` function passed directly
 * to `queryOptions`/`useQuery` already has a stable reference across reactive updates. An inline `select`
 * created inside a whole-options getter is recreated — and so can change reference — every time that getter
 * re-evaluates.
 * @template TQueryFnData - The type your `queryFn` resolves to.
 * @template TError - The type of errors your `queryFn` may throw.
 * @template TData - The type `data` ends up as after `select` runs. Defaults to `TQueryFnData` when no
 * `select` is used.
 * @template TQueryData - The type of data stored in the cache, before `select` runs. Defaults to
 * `TQueryFnData` and can be configured independently of it.
 * @template TQueryKey - The type of your `queryKey`.
 */
export type UseQueryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = MaybeRef<
  {
    [
      Property in keyof QueryObserverOptions<
        TQueryFnData,
        TError,
        TData,
        TQueryData,
        TQueryKey
      >
    ]: Property extends 'enabled' | 'queryKey'
      ? QueryOptions<
          TQueryFnData,
          TError,
          TData,
          TQueryData,
          TQueryKey
        >[Property]
      : Property extends 'queryFn'
        ? MaybeRefDeep<
            | QueryOptions<
                TQueryFnData,
                TError,
                TData,
                TQueryData,
                TQueryKey
              >[Property]
            | SkipTokenForUseQuery
          >
        : MaybeRefDeep<
            QueryOptions<
              TQueryFnData,
              TError,
              TData,
              TQueryData,
              TQueryKey
            >[Property]
          >
  } & ShallowOption
>

type WithUndefinedInitialData<TQueryFnData> = {
  /**
   * If set, this value will be used as the initial data for the query cache (as long as the query hasn't been
   * created or cached yet). If set to a function, the function will be called **once** during the shared/root
   * query initialization, and be expected to synchronously return the initial data. Initial data is
   * considered stale by default unless a `staleTime` has been set. `initialData` **is persisted** to the
   * cache. Unlike `queryKey`/`enabled`, this is not reactive — it isn't re-evaluated on `ref` changes.
   */
  initialData?:
    | undefined
    | InitialDataFunction<NonUndefinedGuard<TQueryFnData>>
    | NonUndefinedGuard<TQueryFnData>
}

type WithDefinedInitialData<TQueryFnData> = {
  /**
   * If set, this value will be used as the initial data for the query cache (as long as the query hasn't been
   * created or cached yet). If set to a function, the function will be called **once** during the shared/root
   * query initialization, and be expected to synchronously return the initial data. Initial data is
   * considered stale by default unless a `staleTime` has been set. `initialData` **is persisted** to the
   * cache. Unlike `queryKey`/`enabled`, this is not reactive — it isn't re-evaluated on `ref` changes.
   */
  initialData:
    | NonUndefinedGuard<TQueryFnData>
    | (() => NonUndefinedGuard<TQueryFnData>)
}

/**
 * The options accepted by the `queryOptions` overload selected when `initialData` is omitted, may be
 * `undefined`, or is a function that may return `undefined` — `data` may be `undefined` while the query is
 * `pending`.
 * @template TQueryFnData - The type your `queryFn` resolves to.
 * @template TError - The type of errors your `queryFn` may throw.
 * @template TData - The type `data` ends up as after `select` runs.
 * @template TQueryKey - The type of your `queryKey`.
 */
export type UndefinedInitialQueryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = UseQueryOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey> &
  WithUndefinedInitialData<TQueryFnData>

/**
 * The options accepted by the `queryOptions` overload selected when `initialData` is known to be defined —
 * `data` is never `undefined` (unless a `select` changes `TData` to include `undefined`).
 * @template TQueryFnData - The type your `queryFn` resolves to.
 * @template TError - The type of errors your `queryFn` may throw.
 * @template TData - The type `data` ends up as after `select` runs.
 * @template TQueryKey - The type of your `queryKey`.
 */
export type DefinedInitialQueryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = UseQueryOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey> &
  WithDefinedInitialData<TQueryFnData>

/**
 * The options returned by the `queryOptions` overload selected when `initialData` is omitted, may be
 * `undefined`, or is a function that may return `undefined`, with the `queryKey` tagged with the query's data
 * and error types.
 */
export type UndefinedInitialQueryOptionsWithDataTag<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = QueryOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey> &
  WithUndefinedInitialData<TQueryFnData> &
  QueryKeyWithDataTag<TQueryKey, TQueryFnData, TError>

/**
 * The options returned by the `queryOptions` overload selected when `initialData` is known to be defined,
 * with the `queryKey` tagged with the query's data and error types.
 */
export type DefinedInitialQueryOptionsWithDataTag<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = QueryOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey> &
  WithDefinedInitialData<TQueryFnData> &
  QueryKeyWithDataTag<TQueryKey, TQueryFnData, TError>

/**
 * You can generally pass everything to `queryOptions` that you can also pass to `useQuery`. These options can
 * be shared across hooks and imperative APIs such as `queryClient.query`. `options.queryKey` is required and
 * is the query key to generate options for.
 *
 * This overload is selected when `initialData` is known to be defined, so the resulting `data` is never
 * `undefined` (unless a `select` changes `TData` to include `undefined`).
 * @param options - The {@link DefinedInitialQueryOptions} to use — everything you can pass to `useQuery`,
 * with `initialData` known to be defined.
 * @returns The same options object, typed so that `queryKey` carries the inferred data type.
 * @see {@link useQuery} to run a query with these options.
 * @example
 * ```vue
 * <script setup lang="ts">
 * import { queryOptions, useQuery } from '@tanstack/vue-query'
 *
 * const postsOptions = queryOptions({
 *   queryKey: ['posts'],
 *   queryFn: fetchPosts,
 *   initialData: [],
 * })
 *
 * // `data` is `Post[]`, never `undefined`, thanks to `initialData` — even if a refetch fails,
 * // so the list stays visible alongside the error.
 * const { data, isError, error } = useQuery(postsOptions)
 * </script>
 * ```
 */
export function queryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: DefinedInitialQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): DefinedInitialQueryOptionsWithDataTag<TQueryFnData, TError, TData, TQueryKey>

/**
 * Same as the plain-object overload, but for options that close over reactive state (`ref`s read inside the
 * function body). Wrap them in a getter so `queryClient` methods like `invalidateQueries` always
 * read the current values. Call the getter before passing its options to `queryClient.query`.
 * @param options - A function returning the {@link DefinedInitialQueryOptions} to use, re-evaluated on demand.
 * @returns A function that returns the same options object, typed so that `queryKey` carries the inferred data
 * type.
 * @see {@link useQuery} to run a query with these options.
 * @example
 * ```vue
 * <script setup lang="ts">
 * import { ref } from 'vue'
 * import { queryOptions, useQuery } from '@tanstack/vue-query'
 *
 * const postId = ref(1)
 * const postOptions = queryOptions(() => ({
 *   queryKey: ['post', postId.value],
 *   queryFn: () => fetchPost(postId.value),
 *   initialData: { id: postId.value, title: '' },
 * }))
 *
 * // Pass the getter itself, not `postOptions()`, so the query keeps reacting to `postId` changes.
 * const { data } = useQuery(postOptions)
 * </script>
 * ```
 */
export function queryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: () => DefinedInitialQueryOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryKey
  >,
): () => DefinedInitialQueryOptionsWithDataTag<
  TQueryFnData,
  TError,
  TData,
  TQueryKey
>

/**
 * You can generally pass everything to `queryOptions` that you can also pass to `useQuery`. These options can
 * be shared across hooks and imperative APIs such as `queryClient.query`. `options.queryKey` is required and
 * is the query key to generate options for.
 * @param options - The {@link UndefinedInitialQueryOptions} to use — everything you can pass to `useQuery`.
 * @returns The same options object, typed so that `queryKey` carries the inferred data type.
 * @see {@link useQuery} to run a query with these options.
 * @example
 * A parameterized factory, so the same options object can be reused per `id`:
 * ```vue
 * <script setup lang="ts">
 * import { queryOptions, useQuery } from '@tanstack/vue-query'
 *
 * function postOptions(id: string) {
 *   return queryOptions({
 *     queryKey: ['post', id],
 *     queryFn: () => fetchPost(id),
 *   })
 * }
 *
 * const { data, isPending, isError, error } = useQuery(postOptions('1'))
 * </script>
 * ```
 */
export function queryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: UndefinedInitialQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): UndefinedInitialQueryOptionsWithDataTag<
  TQueryFnData,
  TError,
  TData,
  TQueryKey
>

/**
 * Same as the plain-object overload, but for options that close over reactive state (`ref`s read inside the
 * function body). Wrap them in a getter so the `queryKey` — and anything else derived from a `ref` — reacts
 * to changes, and so `queryClient` methods like `invalidateQueries` always read the current
 * values. Call the getter before passing its options to `queryClient.query`.
 * @param options - A function returning the {@link UndefinedInitialQueryOptions} to use, re-evaluated on
 * demand.
 * @returns A function that returns the same options object, typed so that `queryKey` carries the inferred
 * data type.
 * @see {@link useQuery} to run a query with these options.
 * @example
 * ```vue
 * <script setup lang="ts">
 * import { ref } from 'vue'
 * import { queryOptions, useQuery, useQueryClient } from '@tanstack/vue-query'
 *
 * const postId = ref(1)
 * const postOptions = queryOptions(() => ({
 *   queryKey: ['post', postId.value],
 *   queryFn: () => fetchPost(postId.value),
 * }))
 *
 * // Pass the getter itself, not `postOptions()`, so the query keeps reacting to `postId` changes.
 * const { data } = useQuery(postOptions)
 * const queryClient = useQueryClient()
 * // `invalidateQueries` calls the getter once to read the current key.
 * queryClient.invalidateQueries(postOptions)
 * </script>
 * ```
 * @example
 * A parameterized factory that disables the query, type safe, until `postId` is set. The whole-options getter
 * re-evaluates `queryFn` on every change to `postId`. `queryFn` can also be a `computed`, but never a bare
 * getter, since a function there is the query function itself:
 * ```vue
 * <script setup lang="ts">
 * import { queryOptions, skipToken, useQuery } from '@tanstack/vue-query'
 *
 * function postOptions(postId: number | undefined) {
 *   return queryOptions(() => ({
 *     queryKey: ['post', postId],
 *     queryFn: postId != null ? () => fetchPost(postId) : skipToken,
 *   }))
 * }
 *
 * const props = defineProps<{ postId: number | undefined }>()
 * const { data, isLoading, isError, error } = useQuery(postOptions(props.postId))
 * </script>
 * ```
 */
export function queryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: () => UndefinedInitialQueryOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryKey
  >,
): () => UndefinedInitialQueryOptionsWithDataTag<
  TQueryFnData,
  TError,
  TData,
  TQueryKey
>

export function queryOptions(options: unknown) {
  return options
}
