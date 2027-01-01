import { QueryClient, dehydrate } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'
import type { DehydratedState } from '@tanstack/query-core'

const issues = range(200, createIssue)

// An app persists its cache. While its data changes, the persister dehydrates
// all queries again, up to once per second. More work per query shows up here.
benchmark('dehydrate a cache of 200 queries 20 times', () => {
  const client = new QueryClient()
  for (const issue of issues) {
    client.setQueryData(['issues', 'detail', issue.id], issue)
  }
  const states: Array<DehydratedState> = []

  return {
    run() {
      for (let save = 0; save < 20; save++) {
        states.push(dehydrate(client))
      }
    },
    verify() {
      expect(states).toHaveLength(20)
      for (const { queries } of states) {
        expect(queries.map((query) => query.state.data)).toEqual(issues)
      }
    },
  }
})
