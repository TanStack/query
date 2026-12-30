import { makeEnvironmentProviders } from '@angular/core'
import { QueryClient as BaseQueryClient } from '@tanstack/query-core'
import { QueryClient } from '@tanstack/query-core/full'
import { provideTanStackQuery as provideQuery } from './providers'
import type { EnvironmentProviders } from '@angular/core'
import type { QueryFeature } from './providers'

// oxlint-disable-next-line eslint-js/no-restricted-syntax
export * from './index'
export { QueryClient }

/**
 * Provides one full client for both injection tokens. Query hooks use the default token.
 * @param queryClientFactory - Creates the full client in the injection context.
 * @param features - Additional features for the shared client.
 * @returns Providers for the current environment injector.
 */
export function provideTanStackQuery(
  queryClientFactory: () => QueryClient,
  ...features: ReadonlyArray<QueryFeature>
): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideQuery(queryClientFactory, ...features),
    { provide: QueryClient, useExisting: BaseQueryClient },
  ])
}
