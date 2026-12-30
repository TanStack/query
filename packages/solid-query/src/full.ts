import { QueryClient as FullQueryClient } from '@tanstack/query-core/full'
import {
  QueryClientProvider as Provider,
  useQueryClient as useBaseQueryClient,
} from './QueryClientProvider'
import type {
  QueryClient as BaseQueryClient,
  QueryClientConfig,
} from './QueryClient'
import type { QueryClientProviderProps as BaseProviderProps } from './QueryClientProvider'

// oxlint-disable-next-line eslint-js/no-restricted-syntax
export * from './index'

/** A client with the adapter defaults and all cache operations as methods. */
export type QueryClient = BaseQueryClient & FullQueryClient

/** Creates a client that also works with the named client functions. */
export const QueryClient: {
  new (config?: QueryClientConfig): QueryClient
  readonly prototype: QueryClient
} = FullQueryClient

/** The full provider requires a client with methods. */
export type QueryClientProviderProps = Omit<BaseProviderProps, 'client'> & {
  client: QueryClient
}

/** Provides the full client through the same context as the default provider. */
export const QueryClientProvider: (
  props: QueryClientProviderProps,
) => ReturnType<typeof Provider> = Provider

/**
 * Returns the supplied full client or the one from the nearest provider.
 * @param queryClient - An optional full client to use instead of the context.
 * @returns The full query client.
 * @throws {Error} If no client is available, or in development if the client has no methods.
 */
export function useQueryClient(queryClient?: QueryClient): QueryClient {
  const client = useBaseQueryClient(queryClient)
  if (
    process.env.NODE_ENV !== 'production' &&
    !('invalidateQueries' in client)
  ) {
    throw new Error(
      'useQueryClient from /full requires a QueryClient from /full. Check the nearest QueryClientProvider.',
    )
  }
  return client as QueryClient
}
