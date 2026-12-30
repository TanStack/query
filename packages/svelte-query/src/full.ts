import { QueryClient } from '@tanstack/query-core/full'
import {
  getQueryClientContext as getBaseClient,
  setQueryClientContext as setBaseClient,
} from './context.js'
import type { QueryClientProviderProps as BaseProps } from './types.js'

// oxlint-disable-next-line eslint-js/no-restricted-syntax
export * from './index.js'
export { QueryClient }
export { default as QueryClientProvider } from './FullQueryClientProvider.svelte'

/** Props for a provider that creates a full client if none is supplied. */
export type QueryClientProviderProps = Omit<BaseProps, 'client'> & {
  client?: QueryClient
}

/** Makes a full client available to descendants through the shared context. */
export const setQueryClientContext: (client: QueryClient) => void =
  setBaseClient

/**
 * Reads the shared Svelte context.
 * @returns The full client from the nearest provider.
 * @throws {Error} If no client is provided, or in development if the client lacks methods.
 */
export function getQueryClientContext(): QueryClient {
  const client = getBaseClient()
  if (
    process.env.NODE_ENV !== 'production' &&
    !('invalidateQueries' in client)
  ) {
    throw new Error(
      'useQueryClient from /full requires a QueryClient from /full.',
    )
  }
  return client as QueryClient
}

/**
 * Gets the full client for this component.
 * @param queryClient - An optional full client.
 * @returns The supplied client or the full client from context.
 */
export function useQueryClient(queryClient?: QueryClient): QueryClient {
  return queryClient ?? getQueryClientContext()
}
