'use client'
import { useQueryClient as useBaseQueryClient } from './QueryClientProvider'
import type { QueryClient } from './full'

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
