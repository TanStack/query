<script lang="ts">
  import { createKey, sleep } from '@tanstack/query-test-utils'
  import { untrack } from 'svelte'
  import { setQueryClientContext } from '../../src/context.js'
  import { createInfiniteQuery } from '../../src/index.js'
  import type {
    QueryClient,
    QueryObserverResult,
  } from '@tanstack/query-core/full'

  type Props = {
    queryClient: QueryClient
    states: { value: Array<QueryObserverResult> }
  }

  let { queryClient, states }: Props = $props()

  setQueryClientContext(queryClient)

  const query = createInfiniteQuery(() => ({
    queryKey: createKey(),
    queryFn: ({ pageParam }) => sleep(10).then(() => pageParam),
    getNextPageParam: (lastPage) => lastPage + 1,
    initialPageParam: 0,
    initialData: { pages: [0], pageParams: [0] },
  }))

  $effect(() => {
    // @ts-expect-error
    states.value = [...untrack(() => states.value), $state.snapshot(query)]
  })
</script>

<div>Status: {query.status}</div>
