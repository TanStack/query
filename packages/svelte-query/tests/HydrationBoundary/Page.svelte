<script lang="ts">
  import { HydrationBoundary, setQueryClientContext } from '../../src/index.js'
  import Post from './Post.svelte'
  import type { QueryClient } from '@tanstack/query-core'
  import type { DehydratedState } from '@tanstack/query-core'

  type Props = {
    queryClient: QueryClient
    dehydratedState: DehydratedState
    id: number
    queryFn: (id: number) => Promise<string>
  }

  let { queryClient, dehydratedState, id, queryFn }: Props = $props()

  setQueryClientContext(queryClient)
</script>

<HydrationBoundary state={dehydratedState}>
  <Post {id} {queryFn} />
</HydrationBoundary>
