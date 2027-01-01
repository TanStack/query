import { QueryObserver } from './queryObserver'
import type { Query } from './query'
import type { QueryClient } from './queryClient'
import type {
  CanFetchOnQueryChange,
  QueryObserverResultContext,
  QueryObserverResultReader,
} from './queryObserver'
import type { Subscribable } from './subscribable'
import type {
  DefaultError,
  DefaultedInfiniteQueryObserverOptions,
  FetchNextPageOptions,
  FetchPreviousPageOptions,
  InfiniteData,
  InfiniteQueryObserverBaseResult,
  InfiniteQueryObserverOptions,
  InfiniteQueryObserverResult,
  QueryKey,
  QueryObserverResult,
  RefetchOptions,
} from './types'
import type { Identity } from './utils'

type InfiniteQueryObserverListener<TData, TError> = (
  result: InfiniteQueryObserverResult<TData, TError>,
) => void

type InfiniteObserverOptionsInput<
  TQueryFnData,
  TError,
  TData,
  TQueryKey extends QueryKey,
  TPageParam,
> =
  | InfiniteQueryObserverOptions<
      TQueryFnData,
      TError,
      TData,
      TQueryKey,
      TPageParam
    >
  | DefaultedInfiniteQueryObserverOptions<
      TQueryFnData,
      TError,
      TData,
      TQueryKey,
      TPageParam
    >

/**
 * An `InfiniteQueryObserver` extends `QueryObserver` to observe and switch
 * between infinite queries. It augments the base `QueryObserverResult` with
 * infinite-query-specific fields and methods, such as `hasNextPage` and
 * `fetchNextPage`, and is the primitive that framework adapters (e.g.
 * `useInfiniteQuery`) build their hooks on top of.
 * @example
 * ```ts
 * const observer = new InfiniteQueryObserver(queryClient, {
 *   queryKey: ['projects'],
 *   queryFn: ({ pageParam }) => fetchProjects(pageParam),
 *   initialPageParam: 0,
 *   getNextPageParam: (lastPage) => lastPage.nextCursor,
 * })
 *
 * const unsubscribe = observer.subscribe((result) => console.log(result))
 * ```
 */
export class InfiniteQueryObserver<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = InfiniteData<TQueryFnData>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> extends QueryObserver<
  TQueryFnData,
  TError,
  TData,
  InfiniteData<TQueryFnData, TPageParam>,
  TQueryKey
> {
  // Type override
  override subscribe!: Subscribable<
    InfiniteQueryObserverListener<TData, TError>
  >['subscribe']

  // Type override
  override getCurrentResult!: ReplaceReturnType<
    QueryObserver<
      TQueryFnData,
      TError,
      TData,
      InfiniteData<TQueryFnData, TPageParam>,
      TQueryKey
    >['getCurrentResult'],
    InfiniteQueryObserverResult<TData, TError>
  >

  constructor(
    client: QueryClient,
    options: InfiniteObserverOptionsInput<
      TQueryFnData,
      TError,
      TData,
      TQueryKey,
      TPageParam
    >,
  ) {
    super(client, options)
  }

  /**
   * Updates the observer's options. Behaves the same as
   * `QueryObserver.setOptions`, additionally marking the options as
   * belonging to an infinite query before delegating to the base
   * implementation.
   * @param options - The new infinite query observer options.
   * @param canFetch - The fetch predicate for the options update.
   */
  override setOptions(
    options: InfiniteObserverOptionsInput<
      TQueryFnData,
      TError,
      TData,
      TQueryKey,
      TPageParam
    >,
    canFetch?: CanFetchOnQueryChange,
  ): void {
    super.setOptions({ ...options, queryType: 'infinite' }, canFetch)
  }

  /**
   * Creates a cached snapshot reader for an infinite query.
   * @param options - The defaulted options used to read and commit the query result.
   * @param canFetch - The fetch predicate for this read and commit.
   * @returns A reader that keeps its result and computation state until commit.
   */
  override createResultReader(
    options: DefaultedInfiniteQueryObserverOptions<
      TQueryFnData,
      TError,
      TData,
      TQueryKey,
      TPageParam
    >,
    canFetch?: CanFetchOnQueryChange,
  ): QueryObserverResultReader<InfiniteQueryObserverResult<TData, TError>> {
    return super.createResultReader(
      {
        ...options,
        queryType: 'infinite',
      },
      canFetch,
    ) as QueryObserverResultReader<InfiniteQueryObserverResult<TData, TError>>
  }

  /**
   * Fetches the next page of the infinite query and returns a promise that
   * resolves with the resulting `InfiniteQueryObserverResult`. The page
   * param used for the fetch is determined by `getNextPageParam`, which
   * receives the current pages/page params and whose result also determines
   * `hasNextPage`.
   * @param options - Set `cancelRefetch` to `false` to ignore the call while a fetch is running,
   * and `throwOnError` to `true` to reject when the fetch fails.
   * @returns A promise that resolves with the result after the next page is fetched. With
   * `cancelRefetch: false`, a running fetch is reused instead, so the next page may not be fetched.
   * @see {@link InfiniteQueryObserver#fetchPreviousPage}
   * @example
   * ```ts
   * const { hasNextPage } = observer.getCurrentResult()
   *
   * if (hasNextPage) {
   *   await observer.fetchNextPage()
   * }
   * ```
   */
  declare fetchNextPage: (
    options?: FetchNextPageOptions,
  ) => Promise<InfiniteQueryObserverResult<TData, TError>>

  /**
   * Fetches the previous page of the infinite query and returns a promise
   * that resolves with the resulting `InfiniteQueryObserverResult`. The page
   * param used for the fetch is determined by `getPreviousPageParam`, which
   * receives the current pages/page params and whose result also determines
   * `hasPreviousPage`.
   * @param options - Set `cancelRefetch` to `false` to ignore the call while a fetch is running,
   * and `throwOnError` to `true` to reject when the fetch fails.
   * @returns A promise that resolves with the result after the previous page is fetched. With
   * `cancelRefetch: false`, a running fetch is reused instead, so the previous page may not be fetched.
   * @see {@link InfiniteQueryObserver#fetchNextPage}
   * @example
   * ```ts
   * const { hasPreviousPage } = observer.getCurrentResult()
   *
   * if (hasPreviousPage) {
   *   await observer.fetchPreviousPage()
   * }
   * ```
   */
  declare fetchPreviousPage: (
    options?: FetchPreviousPageOptions,
  ) => Promise<InfiniteQueryObserverResult<TData, TError>>

  protected override createResult(
    query: Query<
      TQueryFnData,
      TError,
      InfiniteData<TQueryFnData, TPageParam>,
      TQueryKey
    >,
    options: InfiniteObserverOptionsInput<
      TQueryFnData,
      TError,
      TData,
      TQueryKey,
      TPageParam
    >,
    context?: QueryObserverResultContext<
      TQueryFnData,
      TError,
      TData,
      InfiniteData<TQueryFnData, TPageParam>,
      TQueryKey
    >,
    prevResult?: QueryObserverResult<TData, TError>,
    canFetch?: CanFetchOnQueryChange,
  ): InfiniteQueryObserverResult<TData, TError> {
    const parentResult = super.createResult(
      query,
      options,
      context,
      prevResult,
      canFetch,
    )
    const { pages = [], pageParams = [] } = query.state.data ?? {}
    const fetchDirection = query.state.fetchMeta?.fetchMore?.direction

    const result: InfiniteQueryObserverBaseResult<TData, TError> = {
      ...parentResult,
      // QueryObserver calls createResult before subclass field initializers run. The two
      // `declare` fields start out undefined, so ??= gives every result the same functions.
      // Object(fn) returns fn and helps V8 release the observer sooner (see Identity).
      // The casts let us pass internal fetchMore metadata and narrow the result of refetch
      // to the infinite query result that this observer creates.
      // oxlint-disable-next-line typescript/no-unnecessary-condition
      fetchNextPage: (this.fetchNextPage ??= (Object as Identity)(
        (fetchOptions) =>
          this.refetch({
            ...fetchOptions,
            meta: { fetchMore: { direction: 'forward' } },
          } as RefetchOptions) as Promise<
            InfiniteQueryObserverResult<TData, TError>
          >,
      )),
      // oxlint-disable-next-line typescript/no-unnecessary-condition
      fetchPreviousPage: (this.fetchPreviousPage ??= (Object as Identity)(
        (fetchOptions) =>
          this.refetch({
            ...fetchOptions,
            meta: { fetchMore: { direction: 'backward' } },
          } as RefetchOptions) as Promise<
            InfiniteQueryObserverResult<TData, TError>
          >,
      )),
      hasNextPage:
        !!pages.length &&
        options.getNextPageParam(
          pages.at(-1)!,
          pages,
          pageParams.at(-1)!,
          pageParams,
        ) != null,
      hasPreviousPage:
        !!pages.length &&
        options.getPreviousPageParam?.(
          pages[0]!,
          pages,
          pageParams[0]!,
          pageParams,
        ) != null,
      isFetchNextPageError:
        parentResult.isError && fetchDirection === 'forward',
      isFetchingNextPage:
        parentResult.isFetching && fetchDirection === 'forward',
      isFetchPreviousPageError:
        parentResult.isError && fetchDirection === 'backward',
      isFetchingPreviousPage:
        parentResult.isFetching && fetchDirection === 'backward',
      isRefetchError: parentResult.isRefetchError && !fetchDirection,
      isRefetching: parentResult.isRefetching && !fetchDirection,
    }

    return result as InfiniteQueryObserverResult<TData, TError>
  }
}

type ReplaceReturnType<
  TFunction extends (...args: Array<any>) => unknown,
  TReturn,
> = (...args: Parameters<TFunction>) => TReturn
