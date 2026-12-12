<script lang="ts">
  import { HydrationBoundary, createQuery } from '../../src/index.js'
  import type { QueryClient } from '@tanstack/query-core'
  import type { DehydratedState } from '@tanstack/query-core'

  type Props = {
    queryClient: QueryClient
    dehydratedState: DehydratedState
    queryFn: () => Promise<string>
  }

  let { queryClient, dehydratedState, queryFn }: Props = $props()

  const query = createQuery(
    () => ({
      queryKey: ['string'],
      queryFn,
    }),
    () => queryClient,
  )
</script>

<HydrationBoundary state={dehydratedState} {queryClient}>
  <div>data: {query.data ?? 'undefined'}</div>
</HydrationBoundary>
