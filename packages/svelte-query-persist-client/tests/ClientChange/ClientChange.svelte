<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query'

  const query = createQuery(() => ({
    queryKey: ['test'],
    queryFn: () => 'fetched',
    staleTime: Infinity,
  }))
</script>

<div>data: {query.data ?? 'undefined'}</div>
