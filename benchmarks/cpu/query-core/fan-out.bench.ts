import { QueryClient, QueryObserver } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'

const queryKey = ['issues', 'list', { page: 1 }]
const issues = range(100, createIssue)

// 100 rows of a table select their own issue from one list. An event changes
// one issue, so only one row may render. More work per observer shows up here.
benchmark('change 8 issues of a list that 100 rows select from', () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  })
  client.setQueryData(queryKey, issues)
  const rendered: Array<unknown> = []
  const unsubscribes = issues.map((_, row) => {
    const observer = new QueryObserver(client, {
      queryKey,
      queryFn: () => Promise.resolve(issues),
      select: (list) => list[row],
    })
    // The row component reads only `data`
    observer.trackProp('data')
    return observer.subscribe(({ data }) => {
      rendered.push([row, data?.title])
    })
  })

  return {
    async run() {
      for (let row = 0; row < 8; row++) {
        client.setQueryData<typeof issues>(
          queryKey,
          (list) =>
            list?.map((issue) =>
              issue.id === row ? { ...issue, title: 'Changed' } : issue,
            ),
          // Time stands still, but every update needs its own date. Otherwise the
          // results of the other rows are equal, unlike in an app.
          { updatedAt: Date.now() + row + 1 },
        )
        await flushMicrotasks()
      }
    },
    verify() {
      expect(rendered).toEqual(range(8, (row) => [row, 'Changed']))
    },
    cleanup() {
      unsubscribes.forEach((unsubscribe) => unsubscribe())
    },
  }
})
