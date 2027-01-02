import { resolveValue } from '@tanstack/query-core/internal'
import type { QueryClient, QueryState } from '@tanstack/query-core'
import type { QueryErrorResetBoundaryValue } from './QueryErrorResetBoundary'
import type { DefaultedQueryOptions } from './types'

/**
 * Checks whether `throwOnError` sends an error to the nearest error boundary. This needs a query that
 * failed and isn't fetching, and a boundary that hasn't been reset. With `notifyOnChangeProps: 'none'`,
 * errors are never thrown.
 * @param errorResetBoundary - The state of the nearest `QueryErrorResetBoundary`.
 * @param options - The defaulted query options.
 * @param client - The client that owns the query.
 * @param result - The observer result. By default, the state of the query is checked.
 * @returns `true` if the error should be thrown.
 */
export const getHasError = <TError>(
  errorResetBoundary: QueryErrorResetBoundaryValue,
  options: DefaultedQueryOptions<any, TError, any, any, any>,
  client: QueryClient,
  result?: Pick<
    QueryState<unknown, TError>,
    'error' | 'fetchStatus' | 'status'
  >,
) => {
  const query = client.getQueryCache().get<any, TError>(options.queryHash)
  const state = result ?? query?.state

  return (
    query &&
    state!.status === 'error' &&
    state!.fetchStatus !== 'fetching' &&
    !errorResetBoundary.isReset() &&
    options.notifyOnChangeProps !== 'none' &&
    resolveValue(options.throwOnError, state!.error as TError, query)
  )
}
