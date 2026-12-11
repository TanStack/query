<script lang="ts">
  import { QueryClient } from '@tanstack/query-core'
  import { setQueryClientContextBox } from './context.js'
  import type { QueryClientProviderProps } from './types.js'

  const { client = new QueryClient(), children }: QueryClientProviderProps =
    $props()

  setQueryClientContextBox({
    get current() {
      return client
    },
  })

  $effect(() => {
    const mountedClient = client
    mountedClient.mount()
    return () => mountedClient.unmount()
  })
</script>

{@render children()}
