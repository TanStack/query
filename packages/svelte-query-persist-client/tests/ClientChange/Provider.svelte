<script lang="ts">
  import PersistQueryClientProvider from '../../src/PersistQueryClientProvider.svelte'
  import ClientChange from './ClientChange.svelte'
  import type { PersistQueryClientOptions } from '@tanstack/query-persist-client-core'
  import type { OmitKeyof, QueryClient } from '@tanstack/svelte-query'

  type Props = {
    queryClient: QueryClient
    persistOptions: OmitKeyof<PersistQueryClientOptions, 'queryClient'>
  }

  let { queryClient, persistOptions }: Props = $props()
</script>

<PersistQueryClientProvider client={queryClient} {persistOptions}>
  <ClientChange />
</PersistQueryClientProvider>
