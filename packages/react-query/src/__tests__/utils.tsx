import { environmentManager } from '@tanstack/query-core'
import { QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import * as React from 'react'
import { vi } from 'vitest'
import type { QueryClient } from '@tanstack/react-query'
import type { MockInstance } from 'vitest'

export function renderWithClient(
  client: QueryClient,
  ui: React.ReactElement,
): ReturnType<typeof render> {
  const { rerender, ...result } = render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  )
  return {
    ...result,
    rerender: (rerenderUi: React.ReactElement) =>
      rerender(
        <QueryClientProvider client={client}>{rerenderUi}</QueryClientProvider>,
      ),
  } as any
}

export async function renderWithSuspense(
  client: QueryClient,
  ui: React.ReactNode,
  fallback: React.ReactNode = 'loading',
): Promise<ReturnType<typeof renderWithClient>> {
  let rendered!: ReturnType<typeof renderWithClient>

  await act(() => {
    rendered = renderWithClient(
      client,
      <React.Suspense fallback={fallback}>{ui}</React.Suspense>,
    )
  })

  return rendered
}

export function Blink({
  duration,
  children,
}: {
  duration: number
  children: React.ReactNode
}) {
  const [shouldShow, setShouldShow] = React.useState<boolean>(true)

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- shows the children again whenever they or 'duration' change, before the timeout hides them
    setShouldShow(true)
    const timeout = setActTimeout(() => setShouldShow(false), duration)
    return () => {
      clearTimeout(timeout)
    }
  }, [duration, children])

  return shouldShow ? <>{children}</> : <>off</>
}

export function mockOnlineManagerIsOnline(
  value: boolean,
): MockInstance<() => boolean> {
  return vi.spyOn(onlineManager, 'isOnline').mockReturnValue(value)
}

export function setActTimeout(fn: () => void, ms?: number) {
  return setTimeout(() => {
    act(() => {
      fn()
    })
  }, ms)
}

export function setIsServer(value: boolean) {
  const originalIsServer = environmentManager.isServer()
  environmentManager.setIsServer(() => value)
  return () => {
    environmentManager.setIsServer(() => originalIsServer)
  }
}
