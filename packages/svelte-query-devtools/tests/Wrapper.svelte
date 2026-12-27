<script lang="ts">
  import { QueryClientProvider } from '@tanstack/svelte-query'
  import SvelteQueryDevtools from '../src/SvelteQueryDevtools.svelte'
  import type { QueryClient } from '@tanstack/svelte-query'

  type Props = {
    queryClient: QueryClient
    client?: QueryClient
  }

  let { queryClient, client }: Props = $props()
</script>

<QueryClientProvider client={queryClient}>
  <SvelteQueryDevtools {client} />
</QueryClientProvider>
