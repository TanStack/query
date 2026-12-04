<script lang="ts">
  import { createKey, sleep } from '@tanstack/query-test-utils'
  import { setQueryClientContext } from '../../src/context.js'
  import { createMutation, useIsMutating } from '../../src/index.js'
  import type { MutationFilters, QueryClient } from '@tanstack/query-core'

  type Props = {
    queryClient: QueryClient
    filters?: MutationFilters
  }

  let { queryClient, filters }: Props = $props()

  setQueryClientContext(queryClient)

  const mutation = createMutation(() => ({
    mutationKey: createKey(),
    mutationFn: () => sleep(10).then(() => 'data'),
  }))

  const isMutating = useIsMutating(filters)
</script>

<button onclick={() => mutation.mutate()}>Trigger</button>

<div>isMutating: {isMutating.current}</div>
