/* oxlint-disable @eslint-react/dom-no-flush-sync -- `render` has to finish before it returns. */
import { QueryClientProvider } from '@tanstack/react-query'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { QueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'

/**
 * An app outside the document. `render` and `unmount` also run all effects
 * before they return. Files that use this need `@vitest-environment jsdom`.
 */
export function createApp(client: QueryClient) {
  const container = document.createElement('div')
  const root = createRoot(container)

  return {
    render(children: ReactNode) {
      flushSync(() => {
        root.render(
          <QueryClientProvider client={client}>{children}</QueryClientProvider>,
        )
      })
    },
    text: () => container.textContent,
    unmount: () => flushSync(() => root.unmount()),
  }
}
