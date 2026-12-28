import { QueriesObserver, QueryClient } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'
import type { QueryObserverResult } from '@tanstack/query-core'

const issues = range(20, createIssue)
const changedIssues = issues.map((issue) => ({ ...issue, title: 'Changed' }))
const createQueries = () =>
  issues.map((issue, index) => ({
    queryKey: ['issues', 'detail', index],
    queryFn: () => Promise.resolve(issue),
  }))

// A component combines the results of many queries. They arrive together, later
// they change one after the other. Work that is repeated for every query when
// only one result has changed shows up here.
benchmark('combine 20 queries that load, then change one by one', () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  })
  let combined: unknown
  let notifications = 0
  let unsubscribe: (() => void) | undefined
  const options = {
    combine: (results: Array<QueryObserverResult>) =>
      (combined = {
        issues: results.map((result) => result.data),
        isPending: results.some((result) => result.isPending),
      }),
  }

  return {
    async run() {
      // The same order as in `useQueries`
      const observer = new QueriesObserver(client, createQueries(), options)
      observer.setQueries(createQueries(), options)
      unsubscribe = observer.subscribe(() => {
        notifications++
      })
      await flushMicrotasks()
      for (const [index, issue] of changedIssues.entries()) {
        client.setQueryData(['issues', 'detail', index], issue)
        await flushMicrotasks()
      }
    },
    verify() {
      const queries = client.getQueryCache().getAll()
      // Every query has loaded and changed once
      expect(queries.map((query) => query.state.dataUpdateCount)).toEqual(
        range(20, () => 2),
      )
      expect(combined).toEqual({ issues: changedIssues, isPending: false })
      // At least one after loading and one per change
      expect(notifications).toBeGreaterThanOrEqual(21)
    },
    cleanup: () => unsubscribe?.(),
  }
})
