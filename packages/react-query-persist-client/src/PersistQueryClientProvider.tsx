'use client'
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
} from '@tanstack/query-persist-client-core'
import {
  QueryClient,
  QueryClientProvider,
  QueryRestoreSnapshotProvider,
  hydrate,
} from '@tanstack/react-query'
import * as React from 'react'
import type { PersistQueryClientOptions } from '@tanstack/query-persist-client-core'
import type {
  OmitKeyof,
  QueryClientProviderProps,
  QueryState,
} from '@tanstack/react-query'

/**
 * The props of `PersistQueryClientProvider`: the props of `QueryClientProvider`, plus the
 * `persistOptions` and callbacks for when restoring succeeds or fails.
 */
export type PersistQueryClientProviderProps = QueryClientProviderProps & {
  persistOptions: OmitKeyof<PersistQueryClientOptions, 'queryClient'>
  onSuccess?: () => Promise<unknown> | unknown
  onError?: () => Promise<unknown> | unknown
}

/**
 * Creates a restore snapshot with a replay client shared by its hydrating queries.
 * @param client - The live client being restored.
 * @returns The query states and a lazy accessor for the replay client.
 */
function createRestoreSnapshot(client: QueryClient) {
  let replayClient: QueryClient | undefined

  return {
    client,
    states: new Map<string, QueryState | undefined>(),
    getReplayClient: () => (replayClient ??= new QueryClient()),
  }
}

/**
 * Provides the `QueryClient` like `QueryClientProvider`, and restores the persisted client first:
 * while restoring, `useIsRestoring` returns `true` and queries wait for the restore to finish
 * before subscribing. Once restored, the client is saved with the persister whenever the cache
 * changes. If restoration updates a query before React hydrates its Suspense subtree, `useQuery`
 * reads its data from the pre-restore state during hydration and from the live query afterwards.
 * Time-based staleness is evaluated on the client.
 * @param props - The `QueryClientProvider` props, the `persistOptions`, and the `onSuccess` and
 * `onError` callbacks. `onSuccess` is called once restoring finishes, even if nothing was restored
 * (e.g. because the persisted client expired), and `onError` if restoring or `onSuccess` throws.
 * @returns The `QueryClientProvider` wrapping the children.
 */
export const PersistQueryClientProvider = ({
  children,
  persistOptions,
  onSuccess,
  onError,
  ...props
}: PersistQueryClientProviderProps): React.JSX.Element => {
  const [isRestoring, setIsRestoring] = React.useState(true)
  const optionsRef = React.useRef({ persistOptions, onSuccess, onError })
  const didRestoreRef = React.useRef(false)
  const snapshot = React.useMemo(
    () => createRestoreSnapshot(props.client),
    [props.client],
  )
  const restoringContext = React.useMemo(
    () => ({ ...snapshot, isRestoring }),
    [snapshot, isRestoring],
  )

  React.useEffect(() => {
    optionsRef.current = { persistOptions, onSuccess, onError }
  })

  React.useEffect(() => {
    const options = {
      ...optionsRef.current.persistOptions,
      queryClient: props.client,
    }
    if (!didRestoreRef.current) {
      didRestoreRef.current = true
      persistQueryClientRestore(options, (client, state, hydrateOptions) => {
        const cache = client.getQueryCache()
        const previousStates = new Map<string, QueryState | undefined>()
        for (const query of state.queries ?? []) {
          previousStates.set(query.queryHash, cache.get(query.queryHash)?.state)
        }
        try {
          hydrate(client, state, hydrateOptions)
        } finally {
          // Keep only entries that the synchronous restore changed.
          for (const [hash, previous] of previousStates) {
            if (cache.get(hash)?.state !== previous) {
              snapshot.states.set(hash, previous)
            }
          }
        }
      })
        .then(() => optionsRef.current.onSuccess?.())
        .catch(() => optionsRef.current.onError?.())
        .finally(() => {
          // An urgent context update can force a delayed Suspense boundary to client-render.
          React.startTransition(() => setIsRestoring(false))
        })
    }
    return isRestoring ? undefined : persistQueryClientSubscribe(options)
  }, [props.client, isRestoring, snapshot])

  return (
    <QueryClientProvider {...props}>
      <QueryRestoreSnapshotProvider value={restoringContext}>
        {children}
      </QueryRestoreSnapshotProvider>
    </QueryClientProvider>
  )
}
