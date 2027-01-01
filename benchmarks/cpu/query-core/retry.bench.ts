import {
  QueryClient,
  QueryObserver,
  timeoutManager,
} from '@tanstack/query-core'
import { expect } from 'vitest'
import { range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'

const error = new Error('Service Unavailable')

// Timers never fire during a benchmark, so a retry without a delay starts in a
// microtask.
timeoutManager.setTimeoutProvider({
  setTimeout(callback, delay) {
    if (delay === 0) {
      queueMicrotask(callback)
    }
    return 0
  },
  clearTimeout() {},
  setInterval: () => 0,
  clearInterval() {},
})

// The server is down while a page opens. Every query tries it again three
// times, then the page shows the errors. More work per failed request shows up
// here.
benchmark('open a page with 40 queries that fail after 3 retries', () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0 } },
  })
  let requests = 0
  const failureCounts: Array<number> = []

  return {
    async run() {
      for (let id = 0; id < 40; id++) {
        new QueryObserver(client, {
          queryKey: ['issues', 'detail', id],
          queryFn: () => {
            requests++
            return Promise.reject(error)
          },
        }).subscribe((result) => {
          if (result.isError) {
            failureCounts.push(result.failureCount)
          }
        })
      }
      await flushMicrotasks()
    },
    verify() {
      expect(requests).toBe(160)
      expect(failureCounts).toEqual(range(40, () => 4))
    },
  }
})
