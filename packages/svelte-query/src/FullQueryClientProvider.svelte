<script lang="ts">
  import { QueryClient } from '@tanstack/query-core/full'
  import QueryClientProvider from './QueryClientProvider.svelte'
  import type { QueryClientProviderProps } from './full.js'

  const { client = new QueryClient(), children }: QueryClientProviderProps =
    $props()
</script>

<QueryClientProvider {client} {children} />
