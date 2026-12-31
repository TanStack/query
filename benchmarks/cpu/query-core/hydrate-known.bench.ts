import { QueryClient, dehydrate, hydrate } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'

const pages = range(10, (page) =>
  range(20, (row) => createIssue(page * 20 + row)),
)
const updatedAt = Date.now()

// What the server sends for every page
const states = pages.map((issues) => {
  const client = new QueryClient()
  for (const issue of issues) {
    client.setQueryData(['issues', 'detail', issue.id], issue, { updatedAt })
  }
  return dehydrate(client)
})

// Static pages contain the data from the last build. The user goes back and
// forth between them, so the browser already has all of it. Work for queries
// that do not change shows up here.
benchmark('hydrate 10 known pages of 20 queries 10 times', () => {
  const client = new QueryClient({
    defaultOptions: {
      hydrate: {
        deserializeData: (issue: (typeof pages)[number][number]) => ({
          ...issue,
          createdAt: new Date(issue.createdAt),
        }),
      },
    },
  })
  states.forEach((state) => hydrate(client, state))
  const queries = client.getQueryCache().getAll()
  const data = queries.map((query) => query.state.data)

  return {
    run() {
      for (let visit = 0; visit < 10; visit++) {
        states.forEach((state) => hydrate(client, state))
      }
    },
    verify() {
      expect(client.getQueryCache().getAll()).toHaveLength(200)
      queries.forEach((query, index) => {
        expect(query.state.data).toBe(data[index])
      })
    },
  }
})
