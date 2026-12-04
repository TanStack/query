import { createEffect, createMemo, createSignal, onCleanup } from 'solid-js'
import { useQueryClientResolver } from './QueryClientProvider'
import type { MutationFilters } from '@tanstack/query-core'
import type { Accessor } from 'solid-js'
import type { QueryClient } from './QueryClient'

/**
 * The `useIsMutating` primitive returns the `number` of mutations that your application currently has `pending`
 * (useful for app-wide loading indicators).
 * @param filters - An accessor returning the {@link MutationFilters} to narrow down the matched mutations.
 * @param queryClient - An accessor for a custom `QueryClient`. Otherwise, the one from the nearest context
 * will be used.
 * @returns An accessor for the `number` of the mutations that your application currently has `pending`.
 * @example
 * ```tsx
 * import { useIsMutating } from '@tanstack/solid-query'
 *
 * function PostsMutatingIndicator() {
 *   // How many mutations matching the posts prefix are in progress?
 *   const isMutatingPosts = useIsMutating(() => ({ mutationKey: ['posts'] }))
 *
 *   return isMutatingPosts() > 0 ? <span>Saving posts...</span> : null
 * }
 * ```
 */
export function useIsMutating(
  filters?: Accessor<Omit<MutationFilters, 'status'>>,
  queryClient?: Accessor<QueryClient>,
): Accessor<number> {
  const resolveClient = useQueryClientResolver(queryClient)
  const client = createMemo(() => resolveClient())
  const mutationCache = createMemo(() => client().getMutationCache())

  const [mutations, setMutations] = createSignal(
    client().isMutating(filters?.()),
  )

  createEffect(() => {
    setMutations(client().isMutating(filters?.()))

    const unsubscribe = mutationCache().subscribe((event) => {
      if (
        event.type === 'added' ||
        event.type === 'removed' ||
        event.type === 'updated'
      ) {
        setMutations(client().isMutating(filters?.()))
      }
    })

    onCleanup(unsubscribe)
  })

  return mutations
}
