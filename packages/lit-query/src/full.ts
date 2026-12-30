import { QueryClient } from '@tanstack/query-core/full'
import { QueryClientProvider as Provider } from './QueryClientProvider.js'
import {
  getDefaultQueryClient as getDefaultClient,
  useQueryClient as useBaseQueryClient,
} from './context.js'
import type { QueryClient as BaseQueryClient } from '@tanstack/query-core'

// oxlint-disable-next-line eslint-js/no-restricted-syntax
export * from './index.js'
export { QueryClient }

/** Provides a full client on the same Lit context used by the default controllers. */
export class QueryClientProvider extends Provider {
  /** The full client to provide to descendants. */
  declare client: QueryClient
}

/**
 * Checks the client when developing with the migration API.
 * @param client - The client registered by the provider.
 * @returns The registered full client.
 * @throws {Error} In development if the client lacks methods.
 */
function requireFullClient(client: BaseQueryClient): QueryClient {
  if (
    process.env.NODE_ENV !== 'production' &&
    !('invalidateQueries' in client)
  ) {
    throw new Error('Use a QueryClient from /full with the full Lit Query API.')
  }
  return client as QueryClient
}

/**
 * Looks up the default client in the shared Lit registry.
 * @returns The only registered full client, or undefined if there is no unique default.
 */
export function getDefaultQueryClient(): QueryClient | undefined {
  const client = getDefaultClient()
  return client && requireFullClient(client)
}

/**
 * Reads the default client for a Lit component.
 * @returns The only registered full client.
 * @throws {Error} If there is no unique default client.
 */
export function useQueryClient(): QueryClient {
  return requireFullClient(useBaseQueryClient())
}

/**
 * Resolves the full client for a controller.
 * @param explicit - An optional full client.
 * @returns The supplied client or the only registered full client.
 */
export function resolveQueryClient(explicit?: QueryClient): QueryClient {
  return explicit ?? useQueryClient()
}
