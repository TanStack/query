'use client'
import * as React from 'react'
import type { QueryClient } from '@tanstack/query-core'

/**
 * Keeps one observer for as long as the client stays the same. If a render with another client
 * suspends, the committed observer stays intact.
 * @param createObserver - Creates an observer with this render's initial options.
 * @param client - The client resolved for this render.
 * @returns The same observer until the client changes.
 */
export const useObserver = <T extends { client: QueryClient }>(
  createObserver: () => T,
  client: QueryClient,
): T => {
  // oxlint-disable-next-line prefer-const -- only `observer` is reassigned
  let [observer, setObserver] = React.useState(createObserver)

  if (observer.client !== client) {
    setObserver((observer = createObserver()))
  }

  return observer
}
