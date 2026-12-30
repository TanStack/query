<script lang="ts">
  import { getQueryData, useQueryClient } from '@tanstack/svelte-query'
  import { useQueryClient as useFullClient } from '@tanstack/svelte-query/full'

  const client = useQueryClient()
  const full = useFullClient()
  full.setQueryData(['key'], 'cached')
</script>

<div>{client === full && getQueryData(client, ['key'])}</div>
