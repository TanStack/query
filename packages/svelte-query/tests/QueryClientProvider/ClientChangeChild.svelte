<script lang="ts">
  import { createQuery } from '../../src/index.js'

  const query = createQuery(() => ({
    queryKey: ['client'],
    queryFn: () => 'fetched',
    staleTime: Infinity,
  }))
</script>

<div>Data: {query.data ?? 'undefined'}</div>
