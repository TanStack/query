<script lang="ts">
  import {
    isMutating as countMutating,
    createMutation,
    setQueryClientContext,
    useIsMutating,
    useMutationState,
  } from '../../src/index.js'
  import type { MutationFilters, QueryClient } from '@tanstack/query-core'
  import type {
    Accessor,
    CreateMutationOptions,
    MutationStateOptions,
  } from '../../src/index.js'

  type Props = {
    queryClient: QueryClient
    mutationOpts: Accessor<CreateMutationOptions<string>>
    isMutatingFilters?: MutationFilters
    mutationStateOpts?: MutationStateOptions
  }

  let {
    queryClient,
    mutationOpts,
    isMutatingFilters,
    mutationStateOpts,
  }: Props = $props()

  setQueryClientContext(queryClient)

  const mutation = createMutation(mutationOpts)
  const isMutating = useIsMutating(isMutatingFilters)
  const mutationState = useMutationState(mutationStateOpts)

  let clientIsMutating = $state(0)

  $effect(() => {
    const mutationCache = queryClient.getMutationCache()
    clientIsMutating = isMutatingFilters
      ? countMutating(queryClient, isMutatingFilters)
      : countMutating(queryClient)

    const unsubscribe = mutationCache.subscribe(() => {
      clientIsMutating = isMutatingFilters
        ? countMutating(queryClient, isMutatingFilters)
        : countMutating(queryClient)
    })

    return unsubscribe
  })
</script>

<button onclick={() => mutation.mutate()}>mutate</button>

<div>isMutating: {isMutating.current}</div>
<div>clientIsMutating: {clientIsMutating}</div>
<div>
  mutationState: {JSON.stringify(mutationState.map((state) => state.data))}
</div>
