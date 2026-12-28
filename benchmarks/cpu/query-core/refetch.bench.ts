import { QueryClient, QueryObserver, focusManager } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'

const issues = range(20, createIssue)
const refetchedIssues = range(20, createIssue)

// The user returns to a tab and all queries on the page refetch. Nothing has
// changed on the server, so nothing may render. More work per fetch or per
// result shows up here.
benchmark('refetch 20 active queries on 6 window focuses', () => {
  focusManager.setFocused(false)
  const client = new QueryClient()
  client.mount()
  let notifications = 0
  const unsubscribes = issues.map((issue, index) => {
    const observer = new QueryObserver(client, {
      queryKey: ['issues', 'detail', issue.id],
      queryFn: () => Promise.resolve(refetchedIssues[index]!),
      initialData: issue,
    })
    // The component reads only these two
    observer.trackProp('data')
    observer.trackProp('isPending')
    return observer.subscribe(() => {
      notifications++
    })
  })

  return {
    async run() {
      for (let visit = 0; visit < 6; visit++) {
        focusManager.setFocused(true)
        await flushMicrotasks()
        focusManager.setFocused(false)
      }
    },
    verify() {
      const queries = client.getQueryCache().getAll()
      // One response after the mount and one per focus
      expect(queries.map((query) => query.state.dataUpdateCount)).toEqual(
        range(20, () => 7),
      )
      expect(notifications).toBe(0)
    },
    cleanup() {
      unsubscribes.forEach((unsubscribe) => unsubscribe())
      client.unmount()
    },
  }
})
