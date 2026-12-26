'use client'
import * as React from 'react'

const IsHydratingContext = React.createContext<ReadonlyMap<string, number>>(
  new Map(),
)

/**
 * Returns the queries whose dehydrated data a `HydrationBoundary` is still waiting to hydrate, mapped from their
 * query hashes to the `dataUpdatedAt` of that dehydrated data. `useQuery` and friends read this internally, so
 * that a query pending hydration judges staleness on mount by the data about to be hydrated rather than the
 * older data in the cache, and isn't shown as fetching on the first render, matching the server render.
 * @returns The queries pending hydration, or an empty map outside a `HydrationBoundary`.
 */
export const useIsHydrating = () => React.useContext(IsHydratingContext)

/**
 * The Provider that `HydrationBoundary` uses to share the queries pending hydration, read by `useIsHydrating`.
 */
export const IsHydratingProvider = IsHydratingContext.Provider
