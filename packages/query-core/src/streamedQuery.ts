import { contextRetryer } from './retryer'
import type { Retryer } from './retryer'
import type { QueryFunction, QueryFunctionContext, QueryKey } from './types'

type BaseStreamedQueryParams<TQueryFnData, TQueryKey extends QueryKey> = {
  /** Returns an `AsyncIterable` or a promise that resolves to one. */
  streamFn: (
    context: QueryFunctionContext<TQueryKey>,
  ) => AsyncIterable<TQueryFnData> | Promise<AsyncIterable<TQueryFnData>>
  /**
   * Defines how refetches are handled.
   * - `'reset'` (default): resets the query to its initial state before reading the stream.
   * - `'append'`: appends new data to the existing data.
   * - `'replace'`: writes all data to the cache once the stream ends.
   */
  refetchMode?: 'append' | 'reset' | 'replace'
}

type SimpleStreamedQueryParams<
  TQueryFnData,
  TQueryKey extends QueryKey,
> = BaseStreamedQueryParams<TQueryFnData, TQueryKey> & {
  reducer?: never
  initialValue?: never
}

type ReducibleStreamedQueryParams<
  TQueryFnData,
  TData,
  TQueryKey extends QueryKey,
> = BaseStreamedQueryParams<TQueryFnData, TQueryKey> & {
  /**
   * Combines the accumulated data with the next chunk. Provide `initialValue` with a custom reducer.
   */
  reducer: (acc: TData, chunk: TQueryFnData) => TData
  /**
   * The starting value for the reducer when there is no cached data or when
   * `refetchMode` is `'replace'` during a refetch.
   */
  initialValue: TData
}

type StreamedQueryParams<TQueryFnData, TData, TQueryKey extends QueryKey> =
  | SimpleStreamedQueryParams<TQueryFnData, TQueryKey>
  | ReducibleStreamedQueryParams<TQueryFnData, TData, TQueryKey>

/**
 * Creates a query function that streams data from an `AsyncIterable`.
 * By default, the query collects chunks into an array in the order they arrive.
 * If there is no cached data, the first chunk moves the query from `pending` to `success`.
 * If the stream ends without producing any chunks, the query uses the cached data or
 * the initial value. With a `'replace'` refetch, it uses the initial value.
 * The query's `fetchStatus` stays `fetching` while the stream is active.
 * Explicit cancellation stops further cache updates, even if `streamFn` does not read `signal`.
 * If `streamFn` does not read `signal`, the stream continues after the last observer unsubscribes.
 * @param options - The `streamFn` that returns an AsyncIterable to stream data from, and the optional
 * `refetchMode`, `reducer`, and `initialValue` options.
 * @returns A query function to pass as `queryFn`.
 * @example
 * ```ts
 * await queryClient.query({
 *   queryKey: ['data'],
 *   queryFn: streamedQuery({
 *     streamFn: fetchDataInChunks,
 *   }),
 * })
 * ```
 */
export function streamedQuery<
  TQueryFnData = unknown,
  TData = Array<TQueryFnData>,
  TQueryKey extends QueryKey = QueryKey,
>({
  streamFn,
  refetchMode = 'reset',
  reducer = (items, chunk) =>
    [...(items as Array<TQueryFnData>), chunk] as TData,
  initialValue = [] as TData,
}: StreamedQueryParams<TQueryFnData, TData, TQueryKey>): QueryFunction<
  TData,
  TQueryKey
> {
  return async (context) => {
    // Reading `context.signal` instead would mark it as used, which is up to `streamFn`
    const retryer = (context as { [contextRetryer]?: Retryer })[contextRetryer]
    const throwIfCancelled = () => {
      if (retryer?.cancelled) {
        throw retryer.cancelled
      }
    }
    throwIfCancelled()

    const query = context.client.getQueryCache().build<TData>(context.client, {
      queryKey: context.queryKey,
    })
    const isRefetch = query.isFetched()
    if (isRefetch && refetchMode === 'reset') {
      const { fetchFailureCount, fetchFailureReason } = query.state
      query.setState({
        ...query.resetState,
        // Counts the failed attempts of this fetch
        fetchFailureCount,
        fetchFailureReason,
        fetchStatus: 'fetching',
      })
    }

    const isReplaceRefetch = isRefetch && refetchMode === 'replace'
    let result = initialValue

    for await (const chunk of await streamFn(context)) {
      throwIfCancelled()

      if (isReplaceRefetch) {
        // don't append to the cache directly when replace-refetching
        result = reducer(result, chunk)
      } else {
        context.client.setQueryData<TData>(
          query.queryKey,
          (data = initialValue) => reducer(data, chunk),
        )
      }
    }
    // The stream can have ended because of the cancellation
    throwIfCancelled()

    if (isReplaceRefetch) {
      context.client.setQueryData<TData>(query.queryKey, result)
    }
    const data = context.client.getQueryData<TData>(query.queryKey)
    return data === undefined ? initialValue : data
  }
}
