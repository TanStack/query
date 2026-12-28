// @vitest-environment jsdom
import { QueryClient, useQuery } from '@tanstack/react-query'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { flushMicrotasks, memoryBenchmark } from '../../harness'
import { createApp } from '../../react'

const queryKey = ['issues', 'newest']
let fetches = 0

function fetchIssues() {
  const first = 200 * fetches++
  return Promise.resolve(range(200, (row) => createIssue(first + row)))
}

function Widget({ row }: { row: number }) {
  const { data } = useQuery({ queryKey, queryFn: fetchIssues })
  return data?.[row]?.title
}

// A dashboard stays open and refetches a list, which has new issues every time.
// The number grows if a query, an observer or a hook keeps the old ones until
// the next full garbage collection.
memoryBenchmark(
  'refetch 200 issues 6 times, shown by 4 components',
  async () => {
    fetches = 0
    const client = new QueryClient()
    const app = createApp(client)
    app.render(range(4, (row) => <Widget key={row} row={row} />))
    await flushMicrotasks()

    return {
      async run() {
        for (let refetch = 0; refetch < 6; refetch++) {
          client.invalidateQueries({ queryKey })
          await flushMicrotasks()
        }
      },
      verify() {
        expect(fetches).toBe(7)
        expect(app.text()).toBe('Issue 1200Issue 1201Issue 1202Issue 1203')
      },
      cleanup: app.unmount,
    }
  },
  'minor',
)
