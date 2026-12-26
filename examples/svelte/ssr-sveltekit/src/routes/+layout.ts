import { QueryClient } from '@tanstack/svelte-query'
import { browser } from '$app/environment'
import type { LayoutLoad } from './$types'

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        enabled: browser,
        staleTime: 60 * 1000,
      },
    },
  })
}

let browserQueryClient: QueryClient | undefined = undefined

function getQueryClient() {
  if (!browser) {
    return makeQueryClient()
  } else {
    if (!browserQueryClient) browserQueryClient = makeQueryClient()
    return browserQueryClient
  }
}

export const load: LayoutLoad = () => {
  const queryClient = getQueryClient()

  return { queryClient }
}
