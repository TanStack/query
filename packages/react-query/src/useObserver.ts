'use client'
import * as React from 'react'
import type { QueryClient } from '@tanstack/query-core'

/**
 * Keep the committed observer intact if a render with another client suspends.
 * @param client - The client resolved for this render.
 * @param createObserver - Creates an observer with this render's initial options.
 * @returns The same observer until the client changes.
 */
export function useObserver<T>(
  client: QueryClient,
  createObserver: () => T,
): T {
  const createState = () => ({ client, observer: createObserver() })
  const [state, setState] = React.useState(createState)

  if (state.client !== client) {
    const next = createState()
    setState(next)
    return next.observer
  }

  return state.observer
}
