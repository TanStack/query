<script lang="ts">
  import { createQuery } from '../../src/index.js'

  type Props = {
    id: number
    queryFn: (id: number) => Promise<string>
  }

  let { id, queryFn }: Props = $props()

  const query = createQuery(() => ({
    queryKey: ['post', id],
    queryFn: () => queryFn(id),
  }))
</script>

<div>data: {query.data ?? 'undefined'}</div>
