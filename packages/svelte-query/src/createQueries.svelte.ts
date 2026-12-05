import { QueriesObserver } from '@tanstack/query-core'
import { createRawRef } from './containers.svelte.js'
import { useIsRestoring } from './useIsRestoring.js'
import { useQueryClient } from './useQueryClient.js'
import { watchChanges } from './utils.svelte.js'
import type {
  DefaultError,
  OmitKeyof,
  QueriesObserverOptions,
  QueriesPlaceholderDataFunction,
  QueryClient,
  QueryFunction,
  QueryKey,
  ThrowOnError,
} from '@tanstack/query-core'
import type {
  Accessor,
  CreateQueryOptions,
  CreateQueryResult,
  DefinedCreateQueryResult,
} from './types.js'

// This defines the `CreateQueryOptions` that are accepted in `QueriesOptions` & `GetOptions`.
// `placeholderData` function always gets undefined passed
type CreateQueryOptionsForCreateQueries<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = OmitKeyof<
  CreateQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
  'placeholderData'
> & {
  placeholderData?: TQueryFnData | QueriesPlaceholderDataFunction<TQueryFnData>
}

// Avoid TS depth-limit error in case of large array literal
type MAXIMUM_DEPTH = 20

// Widen the type of the symbol to enable type inference even if skipToken is not immutable.
type SkipTokenForCreateQueries = symbol

type GetCreateQueryOptionsForCreateQueries<T> =
  // Part 1: responsible for applying explicit type parameter to function arguments, if object { queryFnData: TQueryFnData, error: TError, data: TData }
  T extends {
    queryFnData: infer TQueryFnData
    error?: infer TError
    data: infer TData
  }
    ? CreateQueryOptionsForCreateQueries<TQueryFnData, TError, TData>
    : T extends { queryFnData: infer TQueryFnData; error?: infer TError }
      ? CreateQueryOptionsForCreateQueries<TQueryFnData, TError>
      : T extends { data: infer TData; error?: infer TError }
        ? CreateQueryOptionsForCreateQueries<unknown, TError, TData>
        : // Part 2: responsible for applying explicit type parameter to function arguments, if tuple [TQueryFnData, TError, TData]
          T extends [infer TQueryFnData, infer TError, infer TData]
          ? CreateQueryOptionsForCreateQueries<TQueryFnData, TError, TData>
          : T extends [infer TQueryFnData, infer TError]
            ? CreateQueryOptionsForCreateQueries<TQueryFnData, TError>
            : T extends [infer TQueryFnData]
              ? CreateQueryOptionsForCreateQueries<TQueryFnData>
              : // Part 3: responsible for inferring and enforcing type if no explicit parameter was provided
                T extends {
                    queryFn?:
                      | QueryFunction<infer TQueryFnData, infer TQueryKey>
                      | SkipTokenForCreateQueries
                    select?: (data: any) => infer TData
                    throwOnError?: ThrowOnError<any, infer TError, any, any>
                  }
                ? CreateQueryOptionsForCreateQueries<
                    TQueryFnData,
                    unknown extends TError ? DefaultError : TError,
                    unknown extends TData ? TQueryFnData : TData,
                    TQueryKey
                  >
                : // Fallback
                  CreateQueryOptionsForCreateQueries

// A defined initialData setting should return a DefinedCreateQueryResult rather than CreateQueryResult
type GetDefinedOrUndefinedQueryResult<T, TData, TError = unknown> = T extends {
  initialData?: infer TInitialData
}
  ? unknown extends TInitialData
    ? CreateQueryResult<TData, TError>
    : TInitialData extends TData
      ? DefinedCreateQueryResult<TData, TError>
      : TInitialData extends () => infer TInitialDataResult
        ? unknown extends TInitialDataResult
          ? CreateQueryResult<TData, TError>
          : TInitialDataResult extends TData
            ? DefinedCreateQueryResult<TData, TError>
            : CreateQueryResult<TData, TError>
        : CreateQueryResult<TData, TError>
  : CreateQueryResult<TData, TError>

type GetCreateQueryResult<T> =
  // Part 1: responsible for mapping explicit type parameter to function result, if object
  T extends { queryFnData: any; error?: infer TError; data: infer TData }
    ? GetDefinedOrUndefinedQueryResult<T, TData, TError>
    : T extends { queryFnData: infer TQueryFnData; error?: infer TError }
      ? GetDefinedOrUndefinedQueryResult<T, TQueryFnData, TError>
      : T extends { data: infer TData; error?: infer TError }
        ? GetDefinedOrUndefinedQueryResult<T, TData, TError>
        : // Part 2: responsible for mapping explicit type parameter to function result, if tuple
          T extends [any, infer TError, infer TData]
          ? GetDefinedOrUndefinedQueryResult<T, TData, TError>
          : T extends [infer TQueryFnData, infer TError]
            ? GetDefinedOrUndefinedQueryResult<T, TQueryFnData, TError>
            : T extends [infer TQueryFnData]
              ? GetDefinedOrUndefinedQueryResult<T, TQueryFnData>
              : // Part 3: responsible for mapping inferred type to results, if no explicit parameter was provided
                T extends {
                    queryFn?:
                      | QueryFunction<infer TQueryFnData, any>
                      | SkipTokenForCreateQueries
                    select?: (data: any) => infer TData
                    throwOnError?: ThrowOnError<any, infer TError, any, any>
                  }
                ? GetDefinedOrUndefinedQueryResult<
                    T,
                    unknown extends TData ? TQueryFnData : TData,
                    unknown extends TError ? DefaultError : TError
                  >
                : // Fallback
                  CreateQueryResult

/**
 * QueriesOptions reducer recursively unwraps function arguments to infer/enforce type param
 */
export type QueriesOptions<
  T extends Array<any>,
  TResults extends Array<any> = [],
  TDepth extends ReadonlyArray<number> = [],
> = TDepth['length'] extends MAXIMUM_DEPTH
  ? Array<CreateQueryOptionsForCreateQueries>
  : T extends []
    ? []
    : T extends [infer Head]
      ? [...TResults, GetCreateQueryOptionsForCreateQueries<Head>]
      : T extends [infer Head, ...infer Tails]
        ? QueriesOptions<
            [...Tails],
            [...TResults, GetCreateQueryOptionsForCreateQueries<Head>],
            [...TDepth, 1]
          >
        : ReadonlyArray<unknown> extends T
          ? T
          : // If T is *some* array but we couldn't assign unknown[] to it, then it must hold some known/homogeneous type!
            // use this to infer the param types in the case of Array.map() argument
            T extends Array<
                CreateQueryOptionsForCreateQueries<
                  infer TQueryFnData,
                  infer TError,
                  infer TData,
                  infer TQueryKey
                >
              >
            ? Array<
                CreateQueryOptionsForCreateQueries<
                  TQueryFnData,
                  TError,
                  TData,
                  TQueryKey
                >
              >
            : // Fallback
              Array<CreateQueryOptionsForCreateQueries>

/**
 * QueriesResults reducer recursively maps type param to results
 */
export type QueriesResults<
  T extends Array<any>,
  TResults extends Array<any> = [],
  TDepth extends ReadonlyArray<number> = [],
> = TDepth['length'] extends MAXIMUM_DEPTH
  ? Array<CreateQueryResult>
  : T extends []
    ? []
    : T extends [infer Head]
      ? [...TResults, GetCreateQueryResult<Head>]
      : T extends [infer Head, ...infer Tails]
        ? QueriesResults<
            [...Tails],
            [...TResults, GetCreateQueryResult<Head>],
            [...TDepth, 1]
          >
        : { [K in keyof T]: GetCreateQueryResult<T[K]> }

/**
 * The `createQueries` function can be used to fetch a variable number of queries.
 * @param createQueriesOptions - The `queries` array to run, and an optional `combine` function, wrapped in an
 * {@link Accessor} so options can be reactive.
 * @param queryClient - Use this to use a custom `QueryClient`. Otherwise, the one from the nearest context
 * will be used.
 * @returns An array with one result per query, in the same order as `queries` — or, if `combine` is provided,
 * whatever `combine` returns.
 * @example
 * ```svelte
 * <script lang="ts">
 *   import { createQueries } from '@tanstack/svelte-query'
 *
 *   let { ids }: { ids: Array<number> } = $props()
 *
 *   const postQueries = createQueries(() => ({
 *     queries: ids.map((id) => ({
 *       queryKey: ['post', id],
 *       queryFn: () => fetchPost(id),
 *       staleTime: Infinity,
 *     })),
 *   }))
 * </script>
 *
 * <ul>
 *   {#each postQueries as query, index (ids[index])}
 *     {#if query.isPending}
 *       <li>Loading...</li>
 *     {:else if query.isError}
 *       <li>Error: {query.error.message}</li>
 *     {:else}
 *       <li>{query.data.title}</li>
 *     {/if}
 *   {/each}
 * </ul>
 * ```
 * @example
 * Combining results into a single value:
 * ```svelte
 * <script lang="ts">
 *   import { createQueries } from '@tanstack/svelte-query'
 *
 *   let { ids }: { ids: Array<number> } = $props()
 *
 *   const combined = createQueries(() => ({
 *     queries: ids.map((id) => ({
 *       queryKey: ['post', id],
 *       queryFn: () => fetchPost(id),
 *     })),
 *     combine: (postQueries) => ({
 *       data: postQueries.map((query) => query.data),
 *       isPending: postQueries.some((query) => query.isPending),
 *       isError: postQueries.some((query) => query.isError),
 *     }),
 *   }))
 * </script>
 *
 * {#if combined.isPending}
 *   Loading...
 * {:else if combined.isError}
 *   Error loading posts
 * {:else}
 *   <ul>
 *     {#each combined.data as post}
 *       <li>{post?.title}</li>
 *     {/each}
 *   </ul>
 * {/if}
 * ```
 */
export function createQueries<
  T extends Array<any>,
  TCombinedResult = QueriesResults<T>,
>(
  createQueriesOptions: Accessor<{
    queries:
      | readonly [...QueriesOptions<T>]
      | readonly [
          ...{ [K in keyof T]: GetCreateQueryOptionsForCreateQueries<T[K]> },
        ]
    combine?: (result: QueriesResults<T>) => TCombinedResult
  }>,
  queryClient?: Accessor<QueryClient>,
): TCombinedResult {
  const client = $derived(useQueryClient(queryClient?.()))
  const isRestoring = useIsRestoring()

  const { queries, combine } = $derived.by(createQueriesOptions)
  const resolvedQueryOptions = $derived(
    queries.map((opts) => {
      const resolvedOptions = client.defaultQueryOptions(opts)
      // Make sure the results are already in fetching state before subscribing or updating options
      resolvedOptions._optimisticResults = isRestoring.current
        ? 'isRestoring'
        : 'optimistic'
      return resolvedOptions
    }),
  )

  // Only a new client creates a new observer, option changes go through `setQueries` below
  // svelte-ignore state_referenced_locally - intentional, initial value
  let observer = $state(
    new QueriesObserver<TCombinedResult>(client, resolvedQueryOptions, {
      combine,
    } as QueriesObserverOptions<TCombinedResult>),
  )
  watchChanges(
    () => client,
    'pre',
    () => {
      observer = new QueriesObserver<TCombinedResult>(
        client,
        resolvedQueryOptions,
        { combine } as QueriesObserverOptions<TCombinedResult>,
      )
    },
  )

  /**
   * Computes the combined result of the observer's queries for the resolved options.
   * @returns The combined result, built from the tracked per-query results.
   */
  function createResult() {
    const [_, getCombinedResult, trackResult] = observer.getOptimisticResult(
      resolvedQueryOptions,
      combine as QueriesObserverOptions<TCombinedResult>['combine'],
    )
    return getCombinedResult(trackResult())
  }

  // @ts-expect-error - the crazy-complex TCombinedResult type doesn't like being called an array
  // svelte-ignore state_referenced_locally
  const [results, update] = createRawRef<TCombinedResult>(createResult())

  $effect(() => {
    const unsubscribe = isRestoring.current
      ? () => undefined
      : observer.subscribe(() => update(createResult()))
    return unsubscribe
  })

  $effect.pre(() => {
    observer.setQueries(resolvedQueryOptions, {
      combine,
    } as QueriesObserverOptions<TCombinedResult>)
    update(createResult())
  })

  return results
}
