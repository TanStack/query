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

const client = new QueryClient()
const app = createApp(client)

// A route loads a list before its page opens. The page stays open and refetches
// the list. The number grows if the page keeps the first one.
memoryBenchmark(
  'refetch 200 issues twice that were loaded before the page',
  () => {
    app.render(null)
    client.clear()
    fetches = 0

    return {
      async run() {
        await client.query({ queryKey, queryFn: fetchIssues })
        app.render(range(4, (row) => <Widget key={row} row={row} />))
        await flushMicrotasks()
        client.invalidateQueries({ queryKey })
        await flushMicrotasks()
      },
      verify() {
        expect(fetches).toBe(3)
        expect(app.text()).toBe('Issue 400Issue 401Issue 402Issue 403')
      },
    }
  },
)
