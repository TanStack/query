<script lang="ts">
  import { useHydrate } from './useHydrate.js'
  import type {
    DehydratedState,
    HydrateOptions,
    QueryClient,
  } from '@tanstack/query-core/full'
  import type { Snippet } from 'svelte'

  type Props = {
    children: Snippet
    state: DehydratedState
    options?: HydrateOptions
    queryClient?: QueryClient
  }

  let { children, state, options, queryClient }: Props = $props()

  useHydrate(state, options, queryClient)
</script>

{@render children()}
