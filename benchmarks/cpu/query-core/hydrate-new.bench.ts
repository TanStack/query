import { QueryClient, dehydrate, hydrate } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'

const pages = range(15, (page) =>
  range(20, (row) => createIssue(page * 20 + row)),
)

// What the server sends for every page
const states = pages.map((issues) => {
  const client = new QueryClient()
  for (const issue of issues) {
    client.setQueryData(['issues', 'detail', issue.id], issue)
  }
  return dehydrate(client)
})

// The user opens one server-rendered page after the other, and the browser does
// not have any of their queries yet. More work to create a query shows up here.
benchmark('hydrate 15 pages of 20 new queries', () => {
  const client = new QueryClient()

  return {
    run() {
      states.forEach((state) => hydrate(client, state))
    },
    verify() {
      const queries = client.getQueryCache().getAll()
      expect(queries.map((query) => query.state.data)).toEqual(pages.flat())
    },
  }
})
