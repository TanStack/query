<script lang="ts">
  import { createQuery } from '../../src/index.js'
  import type { QueryClient } from '@tanstack/query-core'
  import type { Accessor, CreateQueryOptions } from '../../src/index.js'

  type Props = {
    queryClient: QueryClient
    optionsA: Accessor<CreateQueryOptions>
    optionsB: Accessor<CreateQueryOptions>
  }

  let { queryClient, optionsA, optionsB }: Props = $props()

  const a = createQuery(
    () => optionsA(),
    () => queryClient,
  )
  const b = createQuery(
    () => optionsB(),
    () => queryClient,
  )
</script>

{#if a.isError || b.isError}
  <p data-testid="result">error</p>
{:else if a.data === undefined || b.data === undefined}
  <p data-testid="result">loading</p>
{:else}
  <p data-testid="result">{a.data} {b.data}</p>
{/if}
