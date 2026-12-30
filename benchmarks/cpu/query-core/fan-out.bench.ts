import { QueryClient, QueryObserver, setQueryData } from '@tanstack/query-core'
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
  setQueryData(client, queryKey, issues)
  const rendered: Array<unknown> = []
  issues.forEach((_, row) => {
    const observer = new QueryObserver(client, {
      queryKey,
      queryFn: () => Promise.resolve(issues),
      select: (list) => list[row],
    })
    // The row component reads only `data`
    observer.trackProp('data')
    observer.subscribe(({ data }) => {
      rendered.push([row, data?.title])
    })
  })

  return {
    async run() {
      for (let row = 0; row < 8; row++) {
        setQueryData<typeof issues>(client, queryKey, (list) =>
          list?.map((issue) =>
            issue.id === row ? { ...issue, title: 'Changed' } : issue,
          ),
        )
        await flushMicrotasks()
      }
    },
    verify() {
      expect(rendered).toEqual(range(8, (row) => [row, 'Changed']))
    },
  }
})
