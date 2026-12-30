import { QueryClient, QueryObserver, notifyManager } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'

const issues = range(100, createIssue)

// A bulk edit makes every visible row stale. Wait to refetch so the measurement
// covers the cache update and the delivery of all 100 notifications.
benchmark('invalidate 100 queries with one subscriber each', () => {
  const client = new QueryClient()
  const updates: Array<number> = []

  for (const issue of issues) {
    const queryKey = ['issues', 'detail', issue.id]
    client.setQueryData(queryKey, issue)
    const observer = new QueryObserver(client, {
      queryKey,
      queryFn: () => issue,
      staleTime: Infinity,
    })
    observer.trackProp('isStale')
    observer.subscribe(
      notifyManager.batchCalls(({ isStale }) => {
        if (isStale) {
          updates.push(issue.id)
        }
      }),
    )
  }

  return {
    run() {
      return client.invalidateQueries({
        queryKey: ['issues'],
        refetchType: 'none',
      })
    },
    verify() {
      expect(updates).toEqual(issues.map((issue) => issue.id))
      expect(client.isFetching()).toBe(0)
    },
  }
})
