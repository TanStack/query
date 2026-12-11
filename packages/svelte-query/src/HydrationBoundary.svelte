<script lang="ts">
  import { useHydrate } from './useHydrate.js'
  import { useQueryClient } from './useQueryClient.js'
  import { watchChanges } from './utils.svelte.js'
  import type {
    DehydratedState,
    HydrateOptions,
    QueryClient,
  } from '@tanstack/query-core'
  import type { Snippet } from 'svelte'

  type Props = {
    children: Snippet
    state: DehydratedState
    options?: HydrateOptions
    queryClient?: QueryClient
  }

  let { children, state, options, queryClient }: Props = $props()

  const client = $derived(useQueryClient(queryClient))

  // svelte-ignore state_referenced_locally - hydrate before children render, also on the server
  useHydrate(state, options, client)

  watchChanges(
    () => [state, client],
    'pre',
    () => {
      useHydrate(state, options, client)
    },
  )
</script>

{@render children()}
