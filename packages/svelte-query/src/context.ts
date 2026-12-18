import { getContext, setContext } from 'svelte'
import type { QueryClient } from '@tanstack/query-core'
import type { Box } from './containers.svelte'

const _contextKey = Symbol('QueryClient')

/**
 * Retrieves the `QueryClient` set on Svelte's context by `QueryClientProvider` (or by
 * {@link setQueryClientContext} directly). This is what {@link useQueryClient} calls internally.
 * If `QueryClientProvider`'s `client` prop changes, later reads return the new client; a client
 * already read and stored (e.g. `const queryClient = useQueryClient()`) is not updated.
 * @returns The `QueryClient` set on context, whether by `QueryClientProvider` or {@link setQueryClientContext}.
 * @throws {Error} If no `QueryClient` was found in context.
 */
export const getQueryClientContext = (): QueryClient => {
  const client = getContext<Box<QueryClient> | undefined>(_contextKey)?.current
  if (!client) {
    throw new Error(
      'No QueryClient was found in Svelte context. Did you forget to wrap your component with QueryClientProvider?',
    )
  }

  return client
}

/**
 * Sets a `QueryClient` on Svelte's context, so it can be read with {@link getQueryClientContext} (or
 * {@link useQueryClient}) from any descendant component. `QueryClientProvider` wraps this — use it directly
 * only if you need to set the client from your own component instead.
 * @param client - The `QueryClient` to make available to descendant components.
 * @example
 * ```svelte
 * <script lang="ts">
 *   import { QueryClient, QueryClientProvider } from '@tanstack/svelte-query'
 *
 *   const queryClient = new QueryClient()
 * </script>
 *
 * <QueryClientProvider client={queryClient}>
 *   ...
 * </QueryClientProvider>
 * ```
 */
export const setQueryClientContext = (client: QueryClient): void => {
  setQueryClientContextBox({ current: client })
}

/**
 * Sets a box holding the `QueryClient` on Svelte's context, so consumers read its current value.
 * @param client - The box holding the `QueryClient` to make available to descendant components.
 */
export const setQueryClientContextBox = (client: Box<QueryClient>): void => {
  setContext(_contextKey, client)
}

const _isRestoringContextKey = Symbol('isRestoring')

/**
 * Retrieves a `isRestoring` from Svelte's context.
 * @returns The `isRestoring` box set on context, or a box holding `false` if none was set or the
 * context is unavailable.
 */
export const getIsRestoringContext = (): Box<boolean> => {
  try {
    const isRestoring = getContext<Box<boolean> | undefined>(
      _isRestoringContextKey,
    )
    return isRestoring ?? { current: false }
  } catch (error) {
    return { current: false }
  }
}

/**
 * Sets a `isRestoring` on Svelte's context.
 * @param isRestoring - The box holding whether the cache is being restored, e.g. by a persister.
 */
export const setIsRestoringContext = (isRestoring: Box<boolean>): void => {
  setContext(_isRestoringContextKey, isRestoring)
}
