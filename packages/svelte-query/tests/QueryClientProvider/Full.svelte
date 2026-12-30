<script lang="ts">
  import { QueryClientProvider } from '@tanstack/svelte-query/full'
  import FullChild from './FullChild.svelte'
</script>

<QueryClientProvider>
  <FullChild />
</QueryClientProvider>
